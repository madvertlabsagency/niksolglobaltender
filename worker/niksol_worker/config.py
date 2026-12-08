from __future__ import annotations

import os
import socket
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    database_url: str
    worker_id: str = field(default_factory=lambda: f"{socket.gethostname()}-{os.getpid()}")
    user_agent: str = "NIKSOL-Intelligence-Collector/1.0 (+procurement research; respects robots and rate limits)"
    app_base_url: str | None = None
    internal_api_secret: str | None = None
    http_timeout: float = 90.0
    max_response_bytes: int = 250 * 1024 * 1024


def load_settings() -> Settings:
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise SystemExit("DATABASE_URL is not set")
    return Settings(
        database_url=url,
        worker_id=os.environ.get("WORKER_ID") or f"{socket.gethostname()}-{os.getpid()}",
        app_base_url=os.environ.get("APP_BASE_URL") or None,
        internal_api_secret=os.environ.get("INTERNAL_API_SECRET") or None,
    )
