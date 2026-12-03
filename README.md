# Signalroom

Signalroom is a deployment incident-response dashboard for software engineers and SREs.

It turns deployment alerts into a focused triage workspace with:

- AI-generated summaries, severity, root-cause hypotheses, and next steps
- Suspect deployment and commit context
- Incident search, SEV1–3 filters, saved filters, and keyboard shortcuts
- Assignment, escalation, acknowledge, and resolve workflows
- Incident timeline and Markdown post-incident report export
- Supabase email authentication

## Current status

The default demo uses realistic simulated incidents. Simulation exercises the dashboard, database, Gemini triage, timeline, and report flow, but it does not represent live PagerDuty data or send real Slack/PagerDuty notifications. Live PagerDuty ingestion and provider notifications are planned integrations.

## Run locally

Requirements: Node.js 22+.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open <http://localhost:3000>.

For Gemini-generated simulation evidence, set `LLM_API_KEY` in `.env.local`. Without it, the app uses an explicitly labeled local fallback.

## Authentication

Create a Supabase project and set:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-or-publishable-key
AUTH_ALLOWED_EMAILS=you@example.com
```

Use `AUTH_ALLOWED_EMAILS=*` for an open demo where any Supabase-confirmed email can register. Keep the allowlist for a private workspace.

## Database

Local development defaults to SQLite. Hosted deployments require PostgreSQL:

```env
DATABASE_URL=postgresql://...
```

Never commit `.env.local`, API keys, database passwords, webhook secrets, or provider URLs.

## Useful commands

```powershell
npm run dev
npm run build
npm test
npx tsx scripts/smoke.ts
```

## Project structure

```text
src/app/api/                 API routes and webhook ingestion
src/components/              Dashboard, account form, timeline
src/lib/                     Database, PagerDuty, Gemini, auth, triage
database/schema.sql          SQLite/PostgreSQL schema
tests/                       Unit and integration tests
Dockerfile                   Production container
.env.example                 Configuration reference
```

## Planned integrations

The next release will connect real PagerDuty webhooks and status actions, Slack notifications, PagerDuty Events API alerts, and live deployment/commit metadata. These require provider credentials and a public HTTPS deployment.
