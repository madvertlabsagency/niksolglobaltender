#!/usr/bin/env python3
"""Apply database migrations and reference seeds.

Usage:
  python scripts/migrate.py --local            # shim + migrations + seeds (development/test)
  python scripts/migrate.py                    # migrations + seeds (Supabase / production)
  python scripts/migrate.py --reset --local    # DROP and recreate the public schema first (local only)

Applied migrations are tracked in supabase_migrations.schema_migrations, the
same table the Supabase CLI uses, so `supabase db push` treats them as applied.
Seeds are idempotent (ON CONFLICT) and contain reference data only — never
procurement records.
"""
from __future__ import annotations

import argparse
import os
import pathlib
import sys

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "supabase" / "migrations"
SEEDS = ROOT / "supabase" / "seed"
SHIM = ROOT / "supabase" / "local" / "00_auth_shim.sql"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--local", action="store_true", help="apply the local auth shim (never on Supabase)")
    parser.add_argument("--reset", action="store_true", help="drop public schema first (requires --local)")
    parser.add_argument("--no-seed", action="store_true")
    parser.add_argument("--database-url", default=os.environ.get("DATABASE_URL"))
    args = parser.parse_args()

    if not args.database_url:
        print("DATABASE_URL is required", file=sys.stderr)
        return 2
    if args.reset and not args.local:
        print("--reset is only allowed together with --local", file=sys.stderr)
        return 2

    with psycopg.connect(args.database_url, autocommit=True) as conn:
        if args.reset:
            print("Resetting local schemas…")
            conn.execute("drop schema if exists public cascade; drop schema if exists supabase_migrations cascade;"
                         "drop schema if exists auth cascade; drop schema if exists extensions cascade;"
                         "create schema public; grant usage on schema public to public;")
        if args.local:
            print("Applying local auth shim")
            conn.execute(SHIM.read_text())
            conn.execute("select set_config('search_path', 'public, extensions', false)")
            dbname = conn.execute("select current_database()").fetchone()[0]
            conn.execute(f'alter database "{dbname}" set search_path = "$user", public, extensions')

        conn.execute("create schema if not exists supabase_migrations;"
                     "create table if not exists supabase_migrations.schema_migrations ("
                     " version text primary key, statements text[], name text)")
        applied = {r[0] for r in conn.execute("select version from supabase_migrations.schema_migrations")}

        for path in sorted(MIGRATIONS.glob("*.sql")):
            version, _, name = path.stem.partition("_")
            if version in applied:
                continue
            print(f"Applying migration {path.name}")
            with conn.transaction():
                conn.execute("set local search_path = public, extensions")
                conn.execute(path.read_text())
                conn.execute("insert into supabase_migrations.schema_migrations (version, name) values (%s, %s)",
                             (version, name))

        if not args.no_seed:
            for path in sorted(SEEDS.glob("*.sql")):
                print(f"Seeding {path.name}")
                with conn.transaction():
                    conn.execute("set local search_path = public, extensions")
                    conn.execute(path.read_text())
    print("Done.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
