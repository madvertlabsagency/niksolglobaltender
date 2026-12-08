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
2. Apply the schema from your machine (already done for the NIKSOL project):
   ```bash
   DATABASE_URL="postgresql://postgres.<ref>:<password>@<host>:5432/postgres" python scripts/migrate.py
   ```
   Do **not** pass `--local` against Supabase: that flag installs a stand-in auth schema for local development only.
3. Create the organization and first administrator:
   ```bash
   cd apps/web && npx tsx --conditions=react-server scripts/bootstrap.ts --org "NIKSOL Energy" --email you@company.com --name "Your Name" --role org_admin
   ```

## 3. Connect Supabase to Vercel

Easiest: in Vercel open the project → **Integrations** (or the Marketplace) →
**Supabase** → connect the Supabase project. The integration sets
`POSTGRES_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY`; the app reads those names directly, so nothing
else is required. Redeploy afterwards.

Or set the variables by hand (see `.env.example` for all names):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler URI (port 6543) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project anon (publishable) key |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role (secret) key — server only |
| `INTERNAL_API_SECRET` | 24+ random characters (only for the scheduler endpoint) |

`AUTH_MODE` defaults to `supabase`; `APP_BASE_URL` defaults to the Vercel production URL.

## Users

Sign-up is disabled: access is by invitation. To add someone:

1. Record the invitation (SQL Editor, or ask an administrator):
   ```sql
   insert into public.organization_invitations (organization_id, email, role, full_name)
   select id, 'name@company.com', 'bd_manager', 'Full Name' from public.organizations where name = 'NIKSOL Energy';
   ```
   Roles: `org_admin`, `bd_manager`, `procurement_analyst`, `sales_executive`, `viewer`.
2. In Supabase → **Authentication → Users → Add user**, enter the same email and a password
   (tick *Auto Confirm User*). The profile and membership are created automatically.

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
