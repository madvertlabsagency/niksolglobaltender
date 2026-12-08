"""Source synchronisation runner (Workflow A/B/F).

For each page yielded by a connector:
  normalise → classify → scope filter → store immutable raw evidence →
  upsert normalised records → commit page + checkpoint.
A bad record goes to the dead-letter queue and never stops the run. A failing
page (after HTTP retries) ends the run as 'partial' (some progress) or
'failed', keeping the last committed checkpoint so the next run resumes.
Afterwards: award linking, corroboration, duplicate marking, contractor
statistics, source health update, and a post-ingest job for the web pipeline.
"""
from __future__ import annotations

import json
import logging
import time
import traceback
from datetime import datetime, timedelta, timezone

import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from . import __version__
from .config import Settings
from .connectors import REGISTRY, ConnectorContext
from .http import HttpFetchError, HttpPolicyError, SafeHttpClient
from .linking import corroborate_awards, link_awards
from .models import AwardRecord, PlanRecord, TenderRecord
from .normalize import Classifier, CountryResolver
from .persist import Store

log = logging.getLogger("runner")


def json_paths(obj, prefix="", out=None, depth=0) -> set[str]:
    out = set() if out is None else out
    if depth > 6:
        return out
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{prefix}.{k}" if prefix else k
            out.add(p)
            json_paths(v, p, out, depth + 1)
    elif isinstance(obj, list) and obj:
        for v in obj[:3]:
            json_paths(v, prefix + "[]", out, depth + 1)
    return out


class RunLog:
    def __init__(self):
        self.events: list[dict] = []

    def add(self, level: str, msg: str, **extra):
        getattr(log, level if level != "warn" else "warning")(msg)
        if len(self.events) < 300:
            self.events.append({"at": datetime.now(timezone.utc).isoformat(), "level": level, "msg": msg[:1000], **extra})


def load_source(conn, key: str) -> dict:
    row = conn.execute("select * from public.procurement_sources where key=%s", (key,)).fetchone()
    if not row:
        raise SystemExit(f"unknown source {key}")
    return dict(row)


def run_source(settings: Settings, key: str, *, mode: str = "incremental", trigger: str = "cli",
               options: dict | None = None, triggered_by: str | None = None, dry_run: bool = False,
               transport=None) -> dict:
    options = options or {}
    with psycopg.connect(settings.database_url, row_factory=dict_row) as conn:
        conn.execute("set search_path = public, extensions")
        source = load_source(conn, key)
        connector_key = source.get("connector_key") or key
        if connector_key not in REGISTRY:
            raise SystemExit(f"source {key} has no implemented connector")
        if not source["enabled"] and trigger == "schedule":
            return {"status": "skipped", "reason": "disabled"}
        cls_row = conn.cursor(row_factory=psycopg.rows.tuple_row)
        countries = CountryResolver.from_db(cls_row)
        classifier = Classifier.from_db(cls_row)
        scope = (conn.execute("select value from public.application_settings where organization_id is null and key='ingestion.store_scope'")
                 .fetchone() or {}).get("value") or {"mode": "enabled_countries_or_relevant", "relevance_min": 15}
        run_type = {"incremental": "incremental", "backfill": "backfill", "test": "test"}.get(mode, "manual")
        if trigger == "manual" and mode == "incremental":
            run_type = "manual"
        checkpoint = dict(source.get("checkpoint") or {})
        run_id = conn.execute(
            """insert into public.source_sync_runs (source_id, run_type, trigger_type, triggered_by, status, checkpoint_before,
                 worker_id, connector_version) values (%s,%s,%s,%s,'running',%s,%s,%s) returning id""",
            (source["id"], run_type, trigger, triggered_by, Jsonb(checkpoint), settings.worker_id,
             REGISTRY[connector_key].version)).fetchone()["id"]
        conn.execute("update public.procurement_sources set last_attempted_run_at=now() where id=%s", (source["id"],))
        conn.commit()

    http = SafeHttpClient(allowed_hosts=set(source["allowed_hosts"]), rate_per_minute=source["rate_limit_per_minute"],
                          user_agent=settings.user_agent, timeout=settings.http_timeout,
                          max_bytes=settings.max_response_bytes, transport=transport)
    ctx = ConnectorContext(source=source, http=http, countries=countries, mode=mode, options=options)
    connector = REGISTRY[connector_key](ctx)
    replay = options.get("_replay_items")
    if replay is not None:  # dead-letter replay: same normalise/persist path, no checkpoint movement
        from .models import Page as _Page
        connector.fetch = lambda cp: iter([_Page(items=replay, label=f"replay {len(replay)} dead-lettered records")])
        connector.final_checkpoint = lambda cp: None
    runlog = RunLog()
    counts = dict(records_fetched=0, records_new=0, records_updated=0, records_unchanged=0, records_skipped=0,
                  records_failed=0, pages_fetched=0)
    paths_by_type: dict[str, set[str]] = {}
    new_awards: list[str] = []
    new_tenders: list[str] = []
    changed_tenders: list[str] = []
    status, error_message, error_details = "succeeded", None, None
    started = time.monotonic()
    enabled_countries = countries.enabled
    min_rel = float(scope.get("relevance_min", 15))

    with psycopg.connect(settings.database_url, autocommit=True) as conn, \
            psycopg.connect(settings.database_url, autocommit=True) as entity_conn:
        conn.execute("set search_path = public, extensions")
        entity_conn.execute("set search_path = public, extensions")
        try:
            for page in connector.fetch(checkpoint):
                counts["pages_fetched"] += 1
                with conn.transaction():
                    store = Store(conn, source, run_id, entity_conn)
                    for fe in page.fetch_errors:
                        counts["records_failed"] += fe.get("count", 1)
                        conn.execute(
                            """insert into public.ingestion_errors (source_id, sync_run_id, source_record_id, stage, error_message, error_type)
                               values (%s,%s,%s,'fetch',%s,'SourceRecordUnavailable')""",
                            (source["id"], run_id, fe["key"], fe["error"][:2000]))
                    for item in page.items:
                        counts["records_fetched"] += 1
                        if len(paths_by_type.setdefault(item.record_type, set())) < 5000 and counts["records_fetched"] <= 200:
                            json_paths(item.payload, out=paths_by_type[item.record_type])
                        try:
                            records = connector.normalize(item)
                        except Exception as exc:  # noqa: BLE001 - isolate bad records
                            counts["records_failed"] += 1
                            _dead_letter(conn, source["id"], run_id, item, "normalize", exc)
                            continue
                        if not records:
                            counts["records_skipped"] += 1
                            continue
                        classified = []
                        for rec in records:
                            title, body = rec.text_for_classification()
                            c = classifier.classify(title, body, getattr(rec, "cpv_codes", None))
                            supplier_countries = {s.country_code for s in getattr(rec, "suppliers", [])}
                            in_scope = (scope.get("mode") == "all" or rec.country_code in enabled_countries
                                        or c.relevance >= min_rel or bool(supplier_countries & enabled_countries))
                            classified.append((rec, c, in_scope))
                        if not any(s for _, _, s in classified):
                            counts["records_skipped"] += 1
                            continue
                        if dry_run:
                            counts["records_new"] += 1
                            continue
                        try:
                            with conn.transaction():
                                raw_id = store.save_raw(item, None)
                                for rec, c, in_scope in classified:
                                    if not in_scope:
                                        continue
                                    if isinstance(rec, TenderRecord):
                                        outcome = store.upsert_tender(rec, c, raw_id)
                                    elif isinstance(rec, AwardRecord):
                                        outcome = store.upsert_award(rec, c, raw_id)
                                    elif isinstance(rec, PlanRecord):
                                        outcome = store.upsert_plan(rec, c, raw_id)
                                    else:
                                        continue
                                    counts[f"records_{outcome}"] += 1
                        except Exception as exc:  # noqa: BLE001
                            counts["records_failed"] += 1
                            _dead_letter(conn, source["id"], run_id, item, "persist", exc)
                    new_awards += store.new_award_ids
                    new_tenders += store.new_tender_ids
                    changed_tenders += store.changed_tender_ids
                    if page.checkpoint and not dry_run:
                        checkpoint = page.checkpoint
                        conn.execute("update public.procurement_sources set checkpoint=%s where id=%s", (Jsonb(checkpoint), source["id"]))
                    conn.execute(
                        f"update public.source_sync_runs set {', '.join(f'{k}=%s' for k in counts)}, http_requests=%s where id=%s",
                        (*counts.values(), http.metrics.requests, run_id))
                runlog.add("info", f"{key}: committed {page.label} ({len(page.items)} items)")
            final = connector.final_checkpoint(checkpoint)
            if final is not None and not dry_run:
                checkpoint = final
                conn.execute("update public.procurement_sources set checkpoint=%s where id=%s", (Jsonb(checkpoint), source["id"]))
        except (HttpFetchError, HttpPolicyError) as exc:
            status = "partial" if counts["pages_fetched"] > 0 and counts["records_fetched"] > 0 else "failed"
            error_message = str(exc)
            error_details = {"type": type(exc).__name__, "url": getattr(exc, "url", None)}
            runlog.add("error", f"{key}: fetch error: {exc}")
        except Exception as exc:  # noqa: BLE001
            status = "partial" if counts["records_fetched"] > 0 else "failed"
            error_message = f"{type(exc).__name__}: {exc}"
            error_details = {"traceback": traceback.format_exc()[-4000:]}
            runlog.add("error", f"{key}: unexpected error: {exc}")

        if counts["records_failed"] and status == "succeeded":
            status = "partial" if counts["records_failed"] > max(5, counts["records_fetched"] * 0.02) else "succeeded"

        post = {}
        if not dry_run:
            try:
                with conn.transaction():
                    post["linking"] = link_awards(conn, new_awards)
                    post["corroborated"] = corroborate_awards(conn) if key.startswith("worldbank") else 0
                    post["duplicate_tenders"] = mark_duplicate_tenders(conn)
                    if new_awards:
                        conn.execute(
                            """select public.refresh_contractor_stats(array(select distinct contractor_id
                                 from public.contract_award_suppliers where award_id = any(%s::uuid[])))""", (new_awards,))
            except Exception as exc:  # noqa: BLE001
                runlog.add("warn", f"post-processing failed: {exc}")
        schema_changes = None if dry_run else _schema_check(conn, source["id"], paths_by_type, runlog)

        elapsed_ms = int((time.monotonic() - started) * 1000)
        with conn.transaction():
            conn.execute(
                f"""update public.source_sync_runs set status=%s, finished_at=now(), {', '.join(f'{k}=%s' for k in counts)},
                      http_requests=%s, avg_response_ms=%s, checkpoint_after=%s, schema_changes=%s, error_message=%s,
                      error_details=%s, log=%s where id=%s""",
                (status, *counts.values(), http.metrics.requests, http.metrics.avg_ms, Jsonb(checkpoint),
                 Jsonb(schema_changes) if schema_changes else None, error_message,
                 Jsonb(error_details) if error_details else None, Jsonb(runlog.events + [{"post": post, "elapsed_ms": elapsed_ms}]), run_id))
            if mode != "test" and not dry_run:
                _update_health(conn, source, status, counts, http.metrics.avg_ms, error_message)
            if not dry_run and (new_tenders or changed_tenders or new_awards):
                conn.execute(
                    """insert into public.job_queue (job_type, payload, idempotency_key, priority)
                       values ('post_ingest', %s, %s, 10) on conflict (idempotency_key) do nothing""",
                    (Jsonb({"run_id": str(run_id), "source_key": key, "new_tenders": new_tenders[:5000],
                            "changed_tenders": changed_tenders[:5000], "new_awards": new_awards[:5000]}),
                     f"post_ingest:{run_id}"))
    http.close()
    result = {"run_id": str(run_id), "source": key, "status": status, **counts, "http_requests": http.metrics.requests,
              "avg_response_ms": http.metrics.avg_ms, "elapsed_ms": elapsed_ms, "error": error_message, "post": post}
    log.info("run finished: %s", json.dumps(result, default=str))
    return result


def _dead_letter(conn, source_id, run_id, item, stage, exc):
    log.warning("dead-letter %s %s: %s", stage, item.source_record_id, exc)
    try:
        payload = item.payload if len(json.dumps(item.payload, default=str)) < 500_000 else {"truncated": True}
    except (TypeError, ValueError):
        payload = {"unserialisable": True}
    conn.execute(
        """insert into public.ingestion_errors (source_id, sync_run_id, source_record_id, stage, error_message, error_type, payload)
           values (%s,%s,%s,%s,%s,%s,%s)""",
        (source_id, run_id, item.source_record_id, stage, str(exc)[:2000], type(exc).__name__, Jsonb(payload)))


def _schema_check(conn, source_id, paths_by_type: dict[str, set[str]], runlog: RunLog):
    import hashlib
    changes = {}
    with conn.transaction():
        for rtype, paths in paths_by_type.items():
            if not paths:
                continue
            fp = hashlib.sha256("\n".join(sorted(paths)).encode()).hexdigest()[:16]
            prev = conn.execute(
                """select fingerprint, field_paths from public.source_schema_snapshots
                   where source_id=%s and record_type=%s order by last_seen_at desc limit 1""", (source_id, rtype)).fetchone()
            conn.execute(
                """insert into public.source_schema_snapshots (source_id, record_type, fingerprint, field_paths)
                   values (%s,%s,%s,%s) on conflict (source_id, record_type, fingerprint)
                   do update set last_seen_at=now(), sample_count=public.source_schema_snapshots.sample_count+1""",
                (source_id, rtype, fp, sorted(paths)))
            if prev and prev[0] != fp:
                old = set(prev[1])
                # optional fields legitimately come and go; only report missing core paths and new paths
                added, removed = sorted(paths - old)[:50], sorted(old - paths)[:50]
                if added or removed:
                    changes[rtype] = {"added": added, "removed": removed}
                    runlog.add("warn", f"schema change detected for {rtype}: +{len(added)} -{len(removed)} paths")
    return changes or None


def _update_health(conn, source, status, counts, avg_ms, error):
    if status == "succeeded":
        conn.execute(
            """update public.procurement_sources set status='operational', status_reason=null, failure_count=0,
                 last_successful_run_at=now(), next_run_at=now() + make_interval(mins => sync_interval_minutes),
                 new_records_last_run=%s, updated_records_last_run=%s,
                 total_records_collected=(select count(*) from public.raw_source_records r where r.source_id=procurement_sources.id),
                 average_response_ms=%s, verified_at=coalesce(verified_at, now()),
                 data_quality_score=%s where id=%s""",
            (counts["records_new"], counts["records_updated"], avg_ms,
             _quality(counts), source["id"]))
    elif status == "partial":
        conn.execute(
            """update public.procurement_sources set status='degraded', status_reason=%s, failure_count=failure_count+1,
                 next_run_at=now() + interval '30 minutes', new_records_last_run=%s, updated_records_last_run=%s,
                 total_records_collected=(select count(*) from public.raw_source_records r where r.source_id=procurement_sources.id),
                 average_response_ms=%s where id=%s""",
            (f"Last run partial: {error or 'some records failed'}"[:500], counts["records_new"], counts["records_updated"], avg_ms, source["id"]))
    else:
        conn.execute(
            """update public.procurement_sources set failure_count=failure_count+1,
                 status=(case when failure_count+1 >= 3 then 'failed' else 'degraded' end)::public.source_status,
                 status_reason=%s,
                 next_run_at=now() + least(interval '6 hours', interval '15 minutes' * power(2, least(failure_count, 5)))
               where id=%s""", (f"Last run failed: {error}"[:500], source["id"]))


def _quality(counts) -> float:
    fetched = max(1, counts["records_fetched"])
    return round(100.0 * (1 - counts["records_failed"] / fetched), 2)


def mark_duplicate_tenders(conn) -> int:
    """Same official reference + country published by two different sources → keep the earliest, mark the others."""
    return conn.execute(
        """with ranked as (
             select id, dedup_key, source_id,
                    first_value(id) over (partition by dedup_key order by first_seen_at, id) as keep_id,
                    first_value(source_id) over (partition by dedup_key order by first_seen_at, id) as keep_source
             from public.tenders where dedup_key is not null and notice_kind <> 'contract_award_notice')
           update public.tenders t set duplicate_of = r.keep_id
           from ranked r where t.id = r.id and r.id <> r.keep_id and r.source_id <> r.keep_source
             and t.duplicate_of is distinct from r.keep_id""").rowcount


def mark_delayed_sources(conn) -> int:
    return conn.execute(
        """update public.procurement_sources set status='delayed',
             status_reason='No successful run within 3× the sync interval'
           where enabled and status='operational' and last_successful_run_at is not null
             and last_successful_run_at < now() - make_interval(mins => sync_interval_minutes * 3)""").rowcount


def due_sources(conn) -> list[str]:
    return [r[0] for r in conn.execute(
        """select key from public.procurement_sources
           where enabled and connector_key is not null and status <> 'disabled'
             and (next_run_at is null or next_run_at <= now()) order by next_run_at nulls first""").fetchall()]


def replay_dead_letters(settings: Settings, key: str, limit: int = 2000) -> dict:
    from .models import RawItem
    with psycopg.connect(settings.database_url, row_factory=dict_row, autocommit=True) as conn:
        rows = conn.execute(
            """select e.id, e.source_record_id, e.payload, e.stage from public.ingestion_errors e
               join public.procurement_sources s on s.id = e.source_id
               where s.key=%s and e.status='open' and e.payload is not null and not (e.payload ? 'truncated')
               order by e.id limit %s""", (key, limit)).fetchall()
    if not rows:
        return {"source": key, "replayed": 0}
    rtype = {"worldbank_awards": "award", "aiib_project_procurement": "tender_notice"}.get(key, "release")
    items = [RawItem(source_record_id=r["source_record_id"], record_type=rtype, payload=r["payload"]) for r in rows]
    if key == "worldbank_notices":
        for it in items:
            it.record_type = "award_notice" if (it.payload.get("notice_type") or "").lower() == "contract award" else "tender_notice"
            it.source_url = f"https://projects.worldbank.org/en/projects-operations/procurement-detail/{it.source_record_id}"
    result = run_source(settings, key, mode="incremental", trigger="cli", options={"_replay_items": items})
    with psycopg.connect(settings.database_url, autocommit=True) as conn:
        conn.execute(
            """update public.ingestion_errors e set status='resolved', resolved_at=now(), attempts=attempts+1
               where id = any(%s) and not exists (select 1 from public.ingestion_errors n
                 where n.sync_run_id=%s and n.source_record_id=e.source_record_id)""",
            ([r["id"] for r in rows], result["run_id"]))
    return {"source": key, "replayed": len(items), "run": result}
