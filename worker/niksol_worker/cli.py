"""Command-line entry point.

  python -m niksol_worker sync <source_key> [--mode incremental|backfill|test] [--lookback-days N]
                                            [--max-pages N] [--country XX] [--dry-run]
  python -m niksol_worker run-due            # scheduled entry point: due sources + queue + post-ingest
  python -m niksol_worker process-queue      # claim and run queued jobs
  python -m niksol_worker exchange-rates     # load ECB reference rates
  python -m niksol_worker link-awards        # re-run award ↔ tender linking
  python -m niksol_worker sources            # list sources and health
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import logging
import sys
import xml.etree.ElementTree as ET

import httpx
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .config import load_settings
from .http import SafeHttpClient
from .linking import corroborate_awards, link_awards
from .runner import due_sources, mark_delayed_sources, mark_duplicate_tenders, replay_dead_letters, run_source

log = logging.getLogger("cli")
ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"


def cmd_sync(args, settings):
    opts = {}
    if args.lookback_days:
        opts["lookback_days"] = args.lookback_days
    if args.max_pages:
        opts["max_pages"] = args.max_pages
    if args.country:
        opts["country_code"] = args.country.upper()
    if args.fiscal_year:
        opts["fiscal_year"] = args.fiscal_year
    res = run_source(settings, args.source, mode=args.mode, trigger="cli", options=opts, dry_run=args.dry_run)
    print(json.dumps(res, indent=2, default=str))
    return 0 if res["status"] in ("succeeded", "partial", "skipped") else 1


def claim_job(conn, worker_id: str, types: list[str]):
    return conn.execute(
        """update public.job_queue set status='running', locked_by=%s, locked_at=now(), attempts=attempts+1
           where id = (select id from public.job_queue where status='queued' and run_after <= now() and job_type = any(%s)
                       order by priority, run_after for update skip locked limit 1)
           returning *""", (worker_id, types)).fetchone()


def cmd_process_queue(args, settings, max_jobs: int = 50):
    done = 0
    with psycopg.connect(settings.database_url, row_factory=dict_row, autocommit=True) as conn:
        # release jobs whose worker died
        conn.execute("""update public.job_queue set status='queued', locked_by=null
                        where status='running' and locked_at < now() - interval '2 hours'""")
        while done < max_jobs:
            job = claim_job(conn, settings.worker_id, ["source_sync", "source_backfill", "source_test", "exchange_rates"])
            if not job:
                break
            done += 1
            try:
                p = job["payload"] or {}
                if job["job_type"] == "exchange_rates":
                    result = {"rates": load_exchange_rates(settings)}
                else:
                    mode = {"source_sync": "incremental", "source_backfill": "backfill", "source_test": "test"}[job["job_type"]]
                    result = run_source(settings, p["source_key"], mode=mode, trigger="manual",
                                        options=p.get("options") or {}, triggered_by=job.get("created_by"))
                conn.execute("update public.job_queue set status='succeeded', finished_at=now(), result=%s where id=%s",
                             (Jsonb(result), job["id"]))
            except BaseException as exc:  # noqa: BLE001
                dead = job["attempts"] >= job["max_attempts"]
                conn.execute(
                    """update public.job_queue set status=%s, last_error=%s, locked_by=null,
                         run_after=now() + make_interval(secs => 60 * power(2, attempts)) where id=%s""",
                    ("dead" if dead else "queued", str(exc)[:2000], job["id"]))
                if isinstance(exc, KeyboardInterrupt):
                    raise
    print(json.dumps({"jobs_processed": done}))
    return 0


def load_exchange_rates(settings) -> int:
    http = SafeHttpClient(allowed_hosts={"www.ecb.europa.eu"}, rate_per_minute=6, user_agent=settings.user_agent)
    xml = http.get(ECB_URL, expect="text")
    http.close()
    root = ET.fromstring(xml)
    ns = {"e": "http://www.ecb.int/vocabulary/2002-08-01/eurofxref"}
    rows = []
    for day in root.findall(".//e:Cube[@time]", ns):
        for c in day.findall("e:Cube", ns):
            rows.append((c.get("currency"), c.get("rate"), day.get("time")))
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        with conn.transaction():
            for cur, rate, d in rows:
                conn.execute(
                    """insert into public.exchange_rates (base_currency, currency, rate, rate_date, source, source_url)
                       values ('EUR', %s, %s, %s, 'ECB euro foreign exchange reference rates', %s) on conflict do nothing""",
                    (cur, rate, d, ECB_URL))
    return len(rows)


def notify_app(settings, payload: dict) -> bool:
    """Ask the web app to run post-ingest intelligence (matching, notifications). Best-effort."""
    if not (settings.app_base_url and settings.internal_api_secret):
        log.info("APP_BASE_URL / INTERNAL_API_SECRET not set; post_ingest jobs stay queued for the web app")
        return False
    try:
        r = httpx.post(settings.app_base_url.rstrip("/") + "/api/internal/pipeline", json=payload, timeout=300,
                       headers={"Authorization": f"Bearer {settings.internal_api_secret}"})
        log.info("post-ingest pipeline responded %s", r.status_code)
        return r.status_code < 300
    except httpx.HTTPError as exc:
        log.warning("post-ingest call failed: %s", exc)
        return False


def cmd_run_due(args, settings):
    results = []
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        delayed = mark_delayed_sources(conn)
        keys = due_sources(conn)
        has_rates = conn.execute("select count(*) from public.exchange_rates where base_currency='EUR' and rate_date > current_date - 3").fetchone()[0]
    if not has_rates:
        try:
            load_exchange_rates(settings)
        except Exception as exc:  # noqa: BLE001
            log.warning("exchange rate load failed: %s", exc)
    for key in keys:
        try:
            results.append(run_source(settings, key, mode="incremental", trigger="schedule"))
        except Exception as exc:  # noqa: BLE001 - one failing source never stops the others
            log.exception("source %s crashed", key)
            results.append({"source": key, "status": "failed", "error": str(exc)})
    cmd_process_queue(args, settings)
    notify_app(settings, {"reason": "scheduled_run", "sources": [r.get("source") for r in results]})
    print(json.dumps({"delayed_marked": delayed, "runs": results}, indent=2, default=str))
    return 0 if all(r.get("status") != "failed" for r in results) else 1


def cmd_link(args, settings):
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        with conn.transaction():
            stats = link_awards(conn, None)
            stats["corroborated"] = corroborate_awards(conn)
            stats["duplicate_tenders"] = mark_duplicate_tenders(conn)
            conn.execute("select public.refresh_contractor_stats()")
    print(json.dumps(stats, indent=2))
    return 0


def cmd_sources(args, settings):
    with psycopg.connect(settings.database_url, row_factory=dict_row) as conn:
        for r in conn.execute("""select key, status, enabled, last_successful_run_at, total_records_collected, failure_count
                                 from public.procurement_sources order by key"""):
            print(f"{r['key']:28} {r['status']:22} enabled={r['enabled']!s:5} records={r['total_records_collected']:>8} "
                  f"failures={r['failure_count']} last_ok={r['last_successful_run_at']}")
    return 0


def cmd_reclassify(args, settings):
    """Re-run the keyword classifier over stored records after keyword or rule changes."""
    from psycopg.types.json import Jsonb
    from .normalize import Classifier
    changed = {"tenders": 0, "contract_awards": 0}
    award_ids: list[str] = []
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        cl = Classifier.from_db(conn)
        for table, cols in (("tenders", "title, description, cpv_codes"), ("contract_awards", "title, description, null::text[]")):
            rows = conn.execute(f"select id, {cols}, relevance_score, industries from public.{table}").fetchall()
            with conn.transaction():
                for rid, title, body, cpv, old_rel, old_ind in rows:
                    c = cl.classify(title or "", body or "", cpv)
                    if float(old_rel or 0) == c.relevance and list(old_ind or []) == c.industries:
                        continue
                    conn.execute(f"update public.{table} set relevance_score=%s, industries=%s, classification=coalesce(classification, '{{}}'::jsonb) || %s, updated_at=now() where id=%s",
                                 (c.relevance, c.industries, Jsonb(c.as_json()), rid))
                    changed[table] += 1
                    if table == "contract_awards":
                        award_ids.append(str(rid))
        if award_ids:
            conn.execute("""select public.refresh_contractor_stats(array(select distinct contractor_id from public.contract_award_suppliers
                            where award_id = any(%s::uuid[]) and contractor_id is not null))""", (award_ids,))
        if any(changed.values()):
            conn.execute("""insert into public.job_queue (job_type, payload, priority, idempotency_key)
                            values ('match_recompute', '{}'::jsonb, 5, %s) on conflict (idempotency_key) do nothing""",
                         (f"match_recompute:reclassify:{datetime.now(timezone.utc):%Y%m%d%H%M}",))
    print(json.dumps(changed))
    return 0


def main(argv=None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s", stream=sys.stderr)
    p = argparse.ArgumentParser(prog="niksol_worker")
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("sync")
    s.add_argument("source")
    s.add_argument("--mode", default="incremental", choices=["incremental", "backfill", "test"])
    s.add_argument("--lookback-days", type=int)
    s.add_argument("--max-pages", type=int)
    s.add_argument("--country")
    s.add_argument("--fiscal-year", type=int)
    s.add_argument("--dry-run", action="store_true")
    sub.add_parser("run-due")
    sub.add_parser("process-queue")
    sub.add_parser("exchange-rates")
    sub.add_parser("link-awards")
    sub.add_parser("sources")
    sub.add_parser("reclassify")
    r = sub.add_parser("replay-dlq")
    r.add_argument("source")
    args = p.parse_args(argv)
    settings = load_settings()
    if args.cmd == "sync":
        return cmd_sync(args, settings)
    if args.cmd == "run-due":
        return cmd_run_due(args, settings)
    if args.cmd == "process-queue":
        return cmd_process_queue(args, settings)
    if args.cmd == "exchange-rates":
        print(json.dumps({"rates_loaded": load_exchange_rates(settings)}))
        return 0
    if args.cmd == "link-awards":
        return cmd_link(args, settings)
    if args.cmd == "reclassify":
        return cmd_reclassify(args, settings)
    if args.cmd == "replay-dlq":
        print(json.dumps(replay_dead_letters(settings, args.source), indent=2, default=str))
        return 0
    return cmd_sources(args, settings)
