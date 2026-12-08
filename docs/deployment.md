# Deploying NIKSOL Intelligence

The web app runs on Vercel. Data lives in a Postgres database with the
Supabase schema (Supabase is the supported host; it also provides sign-in).
The Python collectors run separately (GitHub Actions or any scheduler) and
write to the same database.

## 1. Vercel project settings

- **Root Directory:** `apps/web`
- **Framework:** Next.js (auto-detected). Install and build commands: defaults (pnpm is detected from the lockfile).
- **Node.js:** 20 or newer.

The build needs no secrets. A deployment without the variables below builds
and serves a "needs setting up" page that names the missing variables.

## 2. Database (Supabase)

1. Create a Supabase project (the free plan is enough to start). Pick a region near the team, e.g. Singapore or Mumbai for Pakistan.
2. Apply the schema from your machine:
   ```bash
   DATABASE_URL="postgresql://postgres.<ref>:<password>@<host>:5432/postgres" python scripts/migrate.py
   ```
   Do **not** pass `--local` against Supabase: that flag installs a stand-in auth schema for local development only.
3. Create the organization and first administrator:
   ```bash
   cd apps/web && npx tsx --conditions=react-server scripts/bootstrap.ts --org "NIKSOL Energy" --email you@company.com --name "Your Name" --role org_admin
   ```

## 3. Environment variables in Vercel

Set these for Production and Preview (see `.env.example` for all names):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler URI (port 6543) |
| `AUTH_MODE` | `supabase` |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server-only) |
| `INTERNAL_API_SECRET` | 24+ random characters |
| `APP_BASE_URL` | The production URL |
| `STORAGE_DRIVER` | `supabase` |

Redeploy after saving them.

## 4. Data collection

Collectors are in `worker/`. Run them on a schedule with the same
`DATABASE_URL`, for example:

```bash
cd worker && python -m niksol_worker run-due   # every source that is due
cd worker && python -m niksol_worker process-queue
```

## Install on phones

The app is a Progressive Web App. On Android (Chrome/Edge) use the **Install**
button in the header or the browser menu → *Install app*. On iPhone, open the
site in Safari → Share → *Add to Home Screen*. Installation needs HTTPS, which
Vercel provides.
