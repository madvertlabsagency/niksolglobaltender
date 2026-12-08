from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from ..http import SafeHttpClient
from ..models import NormalizedRecord, PageIterator, RawItem
from ..normalize import CountryResolver


@dataclass
class ConnectorContext:
    source: dict
    http: SafeHttpClient
    countries: CountryResolver
    mode: str = "incremental"            # incremental | backfill | test
    options: dict = field(default_factory=dict)  # CLI overrides (lookback_days, max_pages, ...)
    now: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    log: logging.Logger = field(default_factory=lambda: logging.getLogger("connector"))

    @property
    def config(self) -> dict:
        return {**(self.source.get("config") or {}), **self.options}


class Connector(ABC):
    key: str = ""
    version: str = "1.0.0"

    def __init__(self, ctx: ConnectorContext):
        self.ctx = ctx

    @abstractmethod
    def fetch(self, checkpoint: dict) -> PageIterator:
        """Yield pages of raw items; each page carries the checkpoint to persist once it is committed."""

    @abstractmethod
    def normalize(self, item: RawItem) -> list[NormalizedRecord]:
        """Convert one raw item to zero or more normalised records. Must be pure (no I/O)."""

    def final_checkpoint(self, checkpoint: dict) -> dict | None:
        """Checkpoint to store after a fully successful run (e.g. advancing a watermark)."""
        return None

    # helpers
    def cfg(self, name: str, default: Any = None) -> Any:
        return self.ctx.config.get(name, default)
