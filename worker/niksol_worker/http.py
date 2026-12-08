"""Safe outbound HTTP client for source connectors.

Guarantees:
  * HTTPS only, host must be in the source's allowlist (SSRF protection);
    IP-literal hosts, credentials in URLs and non-standard ports are refused;
    hosts resolving to private / loopback / link-local addresses are refused.
  * Redirects are followed manually and re-validated against the allowlist.
  * Per-client rate limiting (minimum interval between requests).
  * Retries with exponential backoff + jitter on timeouts, connection errors,
    HTTP 429 (honouring Retry-After), 5xx, and empty / undecodable JSON bodies.
  * Response size cap. Request metrics for source health reporting.
"""
from __future__ import annotations

import ipaddress
import json
import logging
import random
import socket
import time
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx

log = logging.getLogger(__name__)

RETRY_STATUSES = {408, 425, 429, 500, 502, 503, 504, 520, 522, 524}


class HttpPolicyError(Exception):
    """Request refused by policy (not retried)."""


class HttpFetchError(Exception):
    def __init__(self, message: str, status: int | None = None, url: str | None = None):
        super().__init__(message)
        self.status = status
        self.url = url


@dataclass
class HttpMetrics:
    requests: int = 0
    failures: int = 0
    total_ms: float = 0.0
    bytes: int = 0
    retries: int = 0

    @property
    def avg_ms(self) -> int | None:
        return int(self.total_ms / self.requests) if self.requests else None


def validate_url(url: str, allowed_hosts: set[str], resolve: bool = True) -> str:
    parts = urlsplit(url)
    if parts.scheme != "https":
        raise HttpPolicyError(f"only https is allowed: {url}")
    if parts.username or parts.password:
        raise HttpPolicyError("credentials in URL are not allowed")
    if parts.port not in (None, 443):
        raise HttpPolicyError(f"port {parts.port} not allowed")
    host = (parts.hostname or "").lower().rstrip(".")
    if not host:
        raise HttpPolicyError("missing host")
    try:
        ipaddress.ip_address(host)
        raise HttpPolicyError("IP-literal hosts are not allowed")
    except ValueError:
        pass
    if host not in allowed_hosts:
        raise HttpPolicyError(f"host {host} is not in this source's allowlist")
    if resolve:
        try:
            infos = socket.getaddrinfo(host, 443, proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            infos = []  # resolution may happen at an egress proxy; allowlist still applies
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise HttpPolicyError(f"{host} resolves to a non-public address")
    return url


@dataclass
class SafeHttpClient:
    allowed_hosts: set[str]
    rate_per_minute: int = 30
    user_agent: str = "NIKSOL-Intelligence-Collector/1.0"
    timeout: float = 90.0
    max_bytes: int = 250 * 1024 * 1024
    max_retries: int = 5
    backoff_base: float = 2.0
    backoff_cap: float = 90.0
    sleep: Any = time.sleep
    transport: httpx.BaseTransport | None = None
    metrics: HttpMetrics = field(default_factory=HttpMetrics)
    _last_request: float = 0.0

    def __post_init__(self):
        self.allowed_hosts = {h.lower() for h in self.allowed_hosts}
        self._client = httpx.Client(
            timeout=httpx.Timeout(self.timeout, connect=30.0),
            headers={"User-Agent": self.user_agent, "Accept": "application/json, text/plain, */*"},
            follow_redirects=False,
            transport=self.transport,
        )

    def close(self):
        self._client.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    # -- internals ---------------------------------------------------------
    def _throttle(self):
        min_interval = 60.0 / max(1, self.rate_per_minute)
        wait = self._last_request + min_interval - time.monotonic()
        if wait > 0:
            self.sleep(wait)
        self._last_request = time.monotonic()

    def _backoff(self, attempt: int, retry_after: str | None = None) -> float:
        if retry_after:
            try:
                return min(self.backoff_cap, max(1.0, float(retry_after)))
            except ValueError:
                pass
        return min(self.backoff_cap, self.backoff_base ** attempt + random.uniform(0, 1))

    def _send(self, url: str, params: dict | None) -> httpx.Response:
        resolve = self.transport is None
        for _ in range(4):  # at most 3 redirects
            validate_url(url, self.allowed_hosts, resolve=resolve)
            self._throttle()
            started = time.monotonic()
            with self._client.stream("GET", url, params=params) as resp:
                chunks, size = [], 0
                for chunk in resp.iter_bytes():
                    size += len(chunk)
                    if size > self.max_bytes:
                        raise HttpPolicyError(f"response exceeds {self.max_bytes} bytes")
                    chunks.append(chunk)
                resp._content = b"".join(chunks)  # noqa: SLF001 - materialise streamed body
            self.metrics.requests += 1
            self.metrics.total_ms += (time.monotonic() - started) * 1000
            self.metrics.bytes += size
            if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
                url = urljoin(str(resp.url), resp.headers["location"])
                params = None
                continue
            return resp
        raise HttpPolicyError("too many redirects")

    # -- public API --------------------------------------------------------
    def get(self, url: str, params: dict | None = None, expect: str = "json", retries: int | None = None) -> Any:
        last_error: Exception | None = None
        max_retries = self.max_retries if retries is None else retries
        for attempt in range(max_retries + 1):
            try:
                resp = self._send(url, params)
                if resp.status_code in RETRY_STATUSES:
                    err = HttpFetchError(f"HTTP {resp.status_code}", resp.status_code, url)
                    err.retry_after = resp.headers.get("retry-after")  # type: ignore[attr-defined]
                    raise err
                if resp.status_code >= 400:
                    self.metrics.failures += 1
                    raise HttpPolicyError(f"HTTP {resp.status_code} from {url}")  # not retried
                body = resp.content
                if expect == "bytes":
                    return body
                text = body.decode(resp.encoding or "utf-8", errors="replace")
                if expect == "text":
                    return text
                if not text.strip():
                    raise HttpFetchError("empty response body", resp.status_code, url)
                try:
                    return json.loads(text)
                except json.JSONDecodeError as exc:
                    raise HttpFetchError(f"invalid JSON: {exc}", resp.status_code, url) from exc
            except HttpPolicyError:
                raise
            except (HttpFetchError, httpx.TransportError) as exc:
                last_error = exc
                self.metrics.failures += 1
                if attempt >= max_retries:
                    break
                retry_after = None
                if isinstance(exc, HttpFetchError) and exc.status == 429:
                    retry_after = getattr(exc, "retry_after", None)
                delay = self._backoff(attempt + 1, retry_after)
                self.metrics.retries += 1
                log.warning("retrying %s in %.1fs (attempt %d): %s", url, delay, attempt + 1, exc)
                self.sleep(delay)
        status = getattr(last_error, "status", None)
        raise HttpFetchError(f"giving up after {max_retries + 1} attempts: {last_error}", status=status, url=url)
