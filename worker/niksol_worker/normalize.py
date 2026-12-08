"""Normalisation helpers: text, dates, money, countries, and industry classification."""
from __future__ import annotations

import hashlib
import json
import math
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup
from dateutil import parser as dateparser

# ---------------------------------------------------------------------------
# Text
# ---------------------------------------------------------------------------
_WS = re.compile(r"[ \t ]+")


def clean(text: str | None, limit: int | None = None) -> str | None:
    if text is None:
        return None
    text = _WS.sub(" ", str(text)).strip()
    text = re.sub(r"\n\s*\n+", "\n\n", text)
    if not text:
        return None
    if limit and len(text) > limit:
        text = text[: limit - 1].rstrip() + "…"
    return text


def html_to_text(html: str | None) -> str | None:
    if not html:
        return None
    soup = BeautifulSoup(html, "lxml")
    for tag in soup(["script", "style"]):
        tag.decompose()
    text = soup.get_text("\n")
    lines = [_WS.sub(" ", ln).strip() for ln in text.splitlines()]
    return clean("\n".join(ln for ln in lines if ln))


_PUNCT = str.maketrans({"\u2019": "'", "\u2018": "'", "\u02bc": "'", "\u00b4": "'", "`": "'", "\u2013": "-", "\u2014": "-", "\u2010": "-", "\u2011": "-", "\u00a0": " "})


def fold(text: str) -> str:
    """Lower-case and strip Latin diacritics (keeps Arabic / Cyrillic letters)."""
    text = unicodedata.normalize("NFKD", text).translate(_PUNCT)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return text.lower()


def canonical_hash(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()


def looks_like_reference(title: str | None) -> bool:
    """True when a 'title' is really a reference number (e.g. 'SCMU5-26/27-0035', 'RFQ 4714b/26')."""
    if not title:
        return True
    t = title.strip()
    words = re.findall(r"[A-Za-z]{3,}", t)
    digits = sum(c.isdigit() for c in t)
    return len(t) < 6 or (digits >= 2 and len(words) <= 3 and len(t) <= 40)


# ---------------------------------------------------------------------------
# Dates
# ---------------------------------------------------------------------------
def parse_datetime(value, default_tz=timezone.utc) -> datetime | None:
    if value in (None, "", "N/A"):
        return None
    if isinstance(value, datetime):
        dt = value
    elif isinstance(value, date):
        dt = datetime.combine(value, time())
    else:
        s = re.sub(r",(\d{4})\b", r", \1", str(value).strip())  # "Dec 30,2024" -> "Dec 30, 2024"
        if s.startswith("0001-01-01"):
            return None
        try:
            dt = dateparser.parse(s, dayfirst=False)
        except (ValueError, OverflowError, TypeError):
            return None
    if dt is None or dt.year < 1990 or dt.year > 2100:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=default_tz)
    return dt


def parse_date(value) -> date | None:
    dt = parse_datetime(value)
    return dt.date() if dt else None


def local_deadline(day: str | None, hhmm: str | None, tz_name: str | None) -> tuple[datetime | None, bool]:
    """Combine a date and optional local time in the given timezone. Returns (utc_datetime, date_only)."""
    d = parse_date(day)
    if not d:
        return None, False
    tz = ZoneInfo(tz_name) if tz_name else timezone.utc
    if hhmm and re.match(r"^\d{1,2}:\d{2}", hhmm.strip()):
        h, m = (int(x) for x in hhmm.strip()[:5].split(":"))
        if 0 <= h < 24 and 0 <= m < 60:
            return datetime.combine(d, time(h, m), tzinfo=tz).astimezone(timezone.utc), False
    # date only: treat as end of that local day (conservative: never closes early)
    return datetime.combine(d, time(23, 59), tzinfo=tz).astimezone(timezone.utc), True


# ---------------------------------------------------------------------------
# Money
# ---------------------------------------------------------------------------
_MONEY = re.compile(r"\b([A-Z]{3})\s*\$?\s*([0-9][0-9,\s]*(?:\.[0-9]+)?)")
_CURRENCY_WORDS = {"US$": "USD", "$": "USD", "€": "EUR", "£": "GBP"}


def parse_money(text: str | None) -> tuple[float | None, str | None]:
    if not text:
        return None, None
    s = str(text)
    for sym, code in _CURRENCY_WORDS.items():
        if s.strip().startswith(sym):
            s = code + " " + s.strip()[len(sym):]
    m = _MONEY.search(s)
    if not m:
        return None, None
    try:
        amount = float(m.group(2).replace(",", "").replace(" ", ""))
    except ValueError:
        return None, None
    return (amount if amount > 0 else None), m.group(1)


# ---------------------------------------------------------------------------
# Countries
# ---------------------------------------------------------------------------
def norm_alias(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return " ".join("".join(c if c.isalnum() else " " for c in s).split())


class CountryResolver:
    def __init__(self, aliases: dict[str, str], timezones: dict[str, str | None], enabled: set[str]):
        self.aliases = aliases
        self.timezones = timezones
        self.enabled = enabled

    @classmethod
    def from_db(cls, conn) -> "CountryResolver":
        aliases = dict(conn.execute("select alias_normalized, country_code from public.country_aliases").fetchall())
        rows = conn.execute("select code, timezone, collection_enabled from public.countries").fetchall()
        return cls(aliases, {r[0].strip(): r[1] for r in rows}, {r[0].strip() for r in rows if r[2]})

    def resolve(self, value: str | None) -> str | None:
        if not value:
            return None
        v = value.strip()
        if len(v) == 2 and v.upper() in self.timezones:
            return v.upper()
        return self.aliases.get(norm_alias(v))

    def timezone(self, code: str | None) -> str | None:
        return self.timezones.get(code) if code else None


# ---------------------------------------------------------------------------
# Industry classification (keyword dictionary lives in the database)
# ---------------------------------------------------------------------------
ENERGY_CONTEXT = {
    "solar_epc", "utility_solar", "commercial_solar", "industrial_solar", "rooftop_solar", "pv_systems",
    "pv_module_supply", "inverter_supply", "solar_street_lighting", "solar_water_pumping", "rural_electrification",
    "mini_grid", "microgrid", "bess", "hybrid_renewable", "substations", "transmission", "distribution",
    "power_infrastructure", "renewable_energy", "electrical_equipment_supply", "energy_efficiency", "mep_works",
    "electrical_engineering",
}
SOLAR = {"solar_epc", "utility_solar", "commercial_solar", "industrial_solar", "rooftop_solar", "pv_systems",
         "pv_module_supply", "inverter_supply", "solar_street_lighting", "solar_water_pumping"}
# NIKSOL only bids solar work: mirrors public.is_solar_title() in the database.
SOLAR_TITLE = re.compile(r"(solar|photo ?volta|\bpv\b|\bspv\b|\bbess\b|net[- ]?meter|solari[sz]|off[- ]?grid|mini[- ]?grid|"
                         r"renewable energy|energy storage|battery storage|sol[a-z]*aire|fotovolta|inverter.{0,60}batter|"
                         r"batter.{0,60}inverter|lithium.{0,40}(storage|bank))", re.I)
NON_SOLAR = re.compile(r"non[- ]?solar", re.I)
_KV = re.compile(r"(?<![\w.])\d{2,3}(?:[./]\d{1,3})?\s?kv\b", re.I)


@dataclass
class Keyword:
    industry: str
    term: str
    match_type: str
    weight: float
    negative: bool
    pattern: re.Pattern = field(init=False)

    def __post_init__(self):
        case_sensitive = self.match_type == "word" and self.term.isupper()
        term = self.term if case_sensitive else fold(self.term)
        esc = re.escape(term).replace(r"\ ", r"\s+")
        if self.match_type == "prefix":
            expr = rf"(?<!\w){esc}\w*"
        else:
            expr = rf"(?<!\w){esc}(?!\w)"
        self.pattern = re.compile(expr, 0 if case_sensitive else 0)
        self.case_sensitive = case_sensitive


@dataclass
class Classification:
    industries: list[str]
    relevance: float
    matches: dict[str, list[str]]
    energy_context: bool
    solar: bool

    def as_json(self) -> dict:
        return {"industries": self.industries, "relevance": self.relevance, "matches": self.matches,
                "energy_context": self.energy_context, "solar": self.solar, "engine": "keywords-v1"}


class Classifier:
    THRESHOLD = 2.0

    def __init__(self, keywords: list[Keyword], context_required: set[str], cpv_map: dict[str, str] | None = None):
        self.keywords = [k for k in keywords if not k.negative]
        self.negatives = [k for k in keywords if k.negative]
        self.context_required = context_required
        self.cpv_map = cpv_map or {}

    @classmethod
    def from_db(cls, conn) -> "Classifier":
        rows = conn.execute("select industry_code, term, match_type, weight, is_negative from public.keywords").fetchall()
        ctx = {r[0] for r in conn.execute("select code from public.industries where requires_energy_context").fetchall()}
        cpv = dict(conn.execute("select code, industry_code from public.procurement_codes where scheme='cpv' and industry_code is not null").fetchall())
        return cls([Keyword(r[0], r[1], r[2], float(r[3]), r[4]) for r in rows], ctx, cpv)

    @property
    def short_terms(self) -> set[str]:
        if not hasattr(self, "_short"):
            self._short = {k.term for k in self.keywords if len(k.term) <= 4 and " " not in k.term.strip()} | {k.term for k in self.keywords if k.term.isupper() and len(k.term) <= 5}
        return self._short

    def _strip_negatives(self, raw: str, folded: str) -> tuple[str, str]:
        for k in self.negatives:
            folded = k.pattern.sub(" ", folded)
        return raw, folded

    def classify(self, title: str, body: str = "", cpv_codes: list[str] | None = None) -> Classification:
        scores: dict[str, dict[str, float]] = {}
        title_terms: set[str] = set()
        for factor, text in ((2.0, title or ""), (1.0, body or "")):
            if not text:
                continue
            raw, folded = self._strip_negatives(text, fold(text))
            for k in self.keywords:
                hay = raw if k.case_sensitive else folded
                if k.pattern.search(hay):
                    if factor == 2.0:
                        title_terms.add(k.term)
                    bucket = scores.setdefault(k.industry, {})
                    bucket[k.term] = max(bucket.get(k.term, 0), k.weight * factor)
            for m in _KV.findall(raw):
                for ind in ("power_infrastructure", "transmission"):
                    bucket = scores.setdefault(ind, {})
                    bucket[m.strip().lower()] = max(bucket.get(m.strip().lower(), 0), 1.5 * factor)
        for code in cpv_codes or []:
            ind = self.cpv_map.get(code[:8])
            if ind:
                scores.setdefault(ind, {})[f"cpv:{code[:8]}"] = 3.0
        # Short acronyms (GES, PLTS, СЭС, BESS...) collide with unrelated abbreviations and
        # reference codes; they only count when some other, unambiguous term also matched.
        weak = {t for t in self.short_terms}
        strong_hit = any(term not in weak for v in scores.values() for term in v)
        if not strong_hit:
            scores = {}
        totals = {ind: sum(v.values()) for ind, v in scores.items()}
        energy = any(t >= self.THRESHOLD for ind, t in totals.items() if ind in ENERGY_CONTEXT)
        assigned = sorted(
            (ind for ind, t in totals.items()
             if t >= self.THRESHOLD and (ind not in self.context_required or energy)),
            key=lambda i: -totals[i])
        raw_score = sum(totals[i] for i in assigned)
        if any(i in SOLAR for i in assigned):
            raw_score *= 1.25
        relevance = round(100 * (1 - math.exp(-raw_score / 8)), 1) if assigned else 0.0
        # A scope only mentioned deep in the body (e.g. solar street lights inside a road
        # project) is a component, not the subject: keep the tags but cap relevance.
        informative_title = bool(title) and not looks_like_reference(title) and len(title.split()) >= 4
        if assigned and informative_title and not any(t in title_terms for i in assigned for t in scores[i]) and not cpv_codes:
            relevance = min(relevance, 45.0)
        if not SOLAR_TITLE.search(NON_SOLAR.sub(" ", title or "")):
            relevance = 0.0
        return Classification(
            industries=assigned, relevance=relevance,
            matches={i: sorted(scores[i]) for i in assigned},
            energy_context=energy, solar=any(i in SOLAR for i in assigned))
