# Signalroom

A deployment-aware incident workspace built with Next.js App Router, TypeScript, React, SQLite/PostgreSQL and optional Gemini triage. Local simulation runs without an account, external database, API key, or paid service.

## 1. Project folder structure

```text
SUMPagerDuty/
├── database/schema.sql             # Portable SQLite/PostgreSQL schema
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── webhooks/pagerduty/route.ts
│   │   │   ├── incidents/route.ts
│   │   │   ├── incidents/[id]/route.ts
│   │   │   ├── simulate/route.ts
│   │   │   └── session/route.ts
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── globals.css
│   ├── components/dashboard.tsx    # Feed, detail panel, simulation and login
│   └── lib/
│       ├── db.ts                   # Transactional DB adapter
│       ├── http.ts                 # Auth, CSRF and request size limits
│       ├── incidents.ts            # Ingestion, event ordering and durable jobs
│       ├── pagerduty.ts            # HMAC verification and REST updates
│       ├── triage.ts               # Gemini, redaction and local fallback
│       ├── types.ts                # Strict shared JSON schema
│       └── mock.ts                 # Realistic deployment alert
├── scripts/init-db.ts
├── scripts/send-webhook.ts
├── tests/core.test.ts
├── .env.example
├── Dockerfile
├── render.yaml
├── next.config.ts
├── package.json
└── package-lock.json
```

## 2. Database schema and environment

The complete schema is in [database/schema.sql](database/schema.sql). Tables are created automatically on first database access:

| Table | Purpose |
| --- | --- |
| `incidents` | Normalized metadata, current status, custom details, latest raw payload and triage brief |
| `webhook_events` | Every distinct supported event, keyed by PagerDuty event ID; stores the event payload and occurrence/receipt times |
| `triage_jobs` | Persistent pending/running/completed jobs with expiring leases and ownership tokens |

JSON is stored as text to keep one schema compatible with SQLite and PostgreSQL. Primary keys enforce event idempotency, and status updates compare event timestamps. Each event and its new incident/job are committed in one transaction. The database schema is included in serverless bundles.

Copy `.env.example` to `.env.local` when configuring integrations. Next.js reads this file; the signed webhook script loads it too.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Defaults to `file:./data/signalroom.db`. Use the provider's PostgreSQL URL with verified TLS for cloud deployments. |
| `PAGERDUTY_WEBHOOK_SECRET` | Signing secret returned when creating the PagerDuty v3 webhook subscription. Required only for real webhook ingestion. |
| `PAGERDUTY_API_KEY` | Optional REST key for acknowledge/resolve synchronization. |
| `PAGERDUTY_FROM_EMAIL` | PagerDuty user email required by this implementation when REST syncing is enabled. |
| `LLM_API_KEY` | Optional Gemini API key. Without it, briefs use explicitly labeled local rules. |
| `LLM_MODEL` | Defaults to `gemini-2.5-flash`; select an available structured-output model for your account. |
| `DASHBOARD_TOKEN` | Long random workspace access token. Required in production; optional locally. |
| `ENABLE_SIMULATION` | Simulation is always enabled in development. Set `true` to enable it in production demos. |

No credential uses a `NEXT_PUBLIC_` variable. Production API access fails closed without `DASHBOARD_TOKEN`. Enter the token in the login screen; it is exchanged for an HttpOnly, SameSite=Strict cookie (Secure in production). CLI API access can use `Authorization: Bearer <DASHBOARD_TOKEN>`. Rotate the token to invalidate sessions. This is a shared-workspace access gate, not individual-user identity or RBAC.

## 3. Backend webhook handler, verification and summarization

Complete runnable implementations:

- [Webhook route](src/app/api/webhooks/pagerduty/route.ts): accepts triggered, acknowledged and resolved v3 events, limits bodies to 256 KB, verifies the exact raw bytes, validates metadata, persists the event and returns `202` before triage.
- [Signature verification](src/lib/pagerduty.ts): HMAC-SHA256, `v1=` hex signatures, constant-time comparison and support for comma-separated rotation signatures, following [PagerDuty's specification](https://docs.pagerduty.com/developer/verifying-webhook-signatures).
- [Ingestion and jobs](src/lib/incidents.ts): duplicate event IDs are acknowledged without creating duplicate jobs. Older events remain in the audit table without rolling status back. A 60-second lease permits recovery after interrupted processing. A lease token prevents an expired worker from overwriting its replacement.
- [Summarization](src/lib/triage.ts): calls Gemini with an 18-second timeout and a JSON response schema, then applies `JSON.parse` and strict Zod validation. Markdown fences, extra fields, invalid shapes and truncated responses are rejected. All failures preserve raw data and produce a labeled local fallback. Common credential fields are redacted before sending externally; redaction is best-effort and does not guarantee removal of all sensitive information.

The LLM prompt treats payload contents as untrusted data, requests two summary sentences, requires uncertainty and evidence, and never executes suggested commands. The schema contains `plain_english_summary`, `severity_assessment`, `deployment_correlation`, 2–3 `likely_root_causes`, and ordered `recommended_actions` with nullable commands. The two-sentence rule is a prompt instruction; field structure and types are enforced by the parser.

Triage starts through Next.js `after()` after ingestion or manual regeneration. Because `after()` is best-effort, jobs are durable in the database. Dashboard polling resumes pending and expired jobs, including after a server restart. There is no paid queue or external worker. If the process stops and there is no subsequent traffic, recovery waits until the next webhook or dashboard request. A large sustained incident backlog needs an independent worker and operational monitoring.

Quick actions call PagerDuty before changing the local record. An upstream failure leaves local status unchanged. A concurrent update returns `409` so the user can refresh. Without a PagerDuty key, actions are explicitly local-only. UI-simulated incidents always stay local, even when a REST key is configured.

Custom details must be present in the webhook (`data.custom_details` or `data.body`) to be analyzed. PagerDuty does not include full alert logs in every event; this app does not automatically fetch missing alert bodies. Missing data is treated as unknown rather than invented.

## 4. Frontend dashboard and incident detail

[dashboard.tsx](src/components/dashboard.tsx) and [globals.css](src/app/globals.css) implement:

- A responsive incident inbox with status counts, search, status/urgency/service filters and 5-second polling while the tab is visible.
- A detail panel with assignee, service, elapsed time, urgency and a validated HTTPS PagerDuty link.
- A triage brief with explicit Gemini/local/fallback labeling, correlation assessment, ranked hypotheses and a copyable checklist with optional shell commands.
- Expandable raw JSON, acknowledge/resolve actions, and summary regeneration.
- An honest empty state, loading/error feedback, token login and a simulation modal.

The feed shows the latest 200 incidents; filters and counts apply to that window. Checklist ticks are temporary browser state, not persisted incident actions. Simulation uses the same validation, database and triage pipeline as signed webhooks, behind dashboard authentication; the separate dev endpoint intentionally bypasses webhook signing. The CLI example below tests the actual signed endpoint.

## 5. Setup and local testing

Use Node.js 24 LTS (minimum 22.13) and npm. SQLite is built into Node, so no database installation is needed.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), choose **Simulate incident**, then **Send simulated incident**. The checkout incident appears immediately and the local triage brief arrives on the next refresh. Acknowledge, resolve, filter and regenerate without configuring any secrets. Local briefs are deterministic heuristics, not LLM output. For actual LLM output, set a Gemini free-tier key as `LLM_API_KEY` and restart the server.

### Signed webhook test

Set `PAGERDUTY_WEBHOOK_SECRET=local-webhook-test-secret` in `.env.local` and restart the dev server. Run `npm run simulate` for a fresh unique, correctly signed payload on any supported OS. It uses the actual webhook endpoint; unlike the UI dev endpoint, these records are treated as externally ingested incidents.

Alternatively, this Bash/Git Bash example sends a realistic deployment failure using curl. `--data-binary` preserves the exact bytes used for the HMAC:

```bash
export PAGERDUTY_WEBHOOK_SECRET=local-webhook-test-secret
cat > /tmp/pagerduty-event.json <<'JSON'
{
  "event": {
    "id": "evt-checkout-deploy-001",
    "event_type": "incident.triggered",
    "occurred_at": "2026-12-03T10:42:08Z",
    "data": {
      "id": "PTEST01",
      "type": "incident",
      "title": "Checkout 5xx spike after v2.14.0 rollout",
      "status": "triggered",
      "urgency": "high",
      "created_at": "2026-12-03T10:42:08Z",
      "html_url": "https://example.pagerduty.com/incidents/PTEST01",
      "service": {"id": "PSHOP01", "summary": "checkout-api"},
      "assignees": [{"summary": "Alex Morgan"}],
      "custom_details": {
        "environment": "production",
        "deployment_version": "v2.14.0",
        "commit_sha": "a8f2c91",
        "deployed_at": "2026-12-03T10:39:00Z",
        "error_rate": "23%",
        "error_logs": "TimeoutError: connection pool exhausted\n at Pool.acquire (src/database/pool.ts:84:13)\n at OrderRepository.create (src/orders/repository.ts:112:22)",
        "alert_payload": {"active_connections": 20, "pool_max": 20, "waiting_requests": 148}
      }
    }
  }
}
JSON
SIGNATURE=$(node -e "const fs=require('node:fs'),c=require('node:crypto'); process.stdout.write(c.createHmac('sha256',process.env.PAGERDUTY_WEBHOOK_SECRET).update(fs.readFileSync('/tmp/pagerduty-event.json')).digest('hex'))")
curl -i http://localhost:3000/api/webhooks/pagerduty \
  -H 'Content-Type: application/json' \
  -H "X-PagerDuty-Signature: v1=$SIGNATURE" \
  --data-binary @/tmp/pagerduty-event.json
```

Expect `202`. Sending it again returns `duplicate: true`. Alter the body without recomputing the signature to get `401`. For status tests, change `event.id`, use `incident.acknowledged` or `incident.resolved`, advance `occurred_at`, keep `data.id`, and recompute the signature.

### Quality checks

```sh
npm run typecheck
npm test
npm run build
node_modules/.bin/tsx scripts/smoke.ts
```

Tests cover signature tampering/rotation, validation, same-origin/auth behavior, event deduplication, out-of-order updates, durable job claiming, regeneration coalescing, strict JSON parsing, provider errors/timeouts, redaction and simulation isolation. The smoke script starts an isolated production server on port 3107 with temporary SQLite storage, tests the HTTP flow, then shuts it down. Live Gemini and PagerDuty calls require your keys and are not covered by credential-free tests. Hosted PostgreSQL deployment requires separate verification with your database.

### Deployment and costs

The source dependencies and local demo are free. Hosting, real PagerDuty service and LLM availability have provider-specific limits; no provider can be promised permanently free production incident management.

**Vercel + free PostgreSQL:** import the repository as a Next.js project, select Node 24, use `npm ci` / `npm run build`, and set `DATABASE_URL` to an external PostgreSQL connection string (for example Neon), `DASHBOARD_TOKEN` and `PAGERDUTY_WEBHOOK_SECRET`. Add optional integration variables. SQLite is rejected on Vercel because its filesystem is not persistent. Set `ENABLE_SIMULATION=true` for a demo. The schema initializes on first access; the database role needs table creation rights. Check [Vercel Hobby terms and limits](https://vercel.com/docs/plans/hobby) and [Neon's free allocation](https://neon.com/pricing) for suitability before using an organizational on-call workload.

**Render + free PostgreSQL:** use the included `render.yaml` Blueprint or create a Node web service with build `npm ci && npm run build` and start `npm start -- --hostname 0.0.0.0 --port $PORT`. Set an external PostgreSQL URL, preferably a persistent free provider, and the environment variables above. Retrieve the generated dashboard token from the Render environment settings. Free web instances sleep and have ephemeral storage; free Render Postgres expires. This affects webhook timeliness and makes the free tier a demo option, not a reliable production on-call backend. See [Render free-tier limits](https://render.com/docs/free).

**AWS:** the included Dockerfile supports a Node container on an existing EC2 host. Build `docker build -t signalroom .` and run with a production environment file, external PostgreSQL and an HTTPS reverse proxy forwarding the original Host header. For example `docker run -d --name signalroom --restart unless-stopped --env-file .env.production -p 127.0.0.1:3000:3000 signalroom`. Configure HTTPS on the host and expose the reverse proxy, not the bare Node port. AWS deployment is portable but requires host/network/TLS setup. The [AWS Free Tier](https://aws.amazon.com/free/) is eligibility/credit/time limited; this is not a guaranteed permanently free AWS service. Do not enable paid resources assuming they are free.

**Gemini:** choose a model and account eligible for the [Gemini API free tier](https://ai.google.dev/gemini-api/docs/pricing), avoid enabling paid billing if zero spend is required, and review the provider's data-use terms before sending incident logs. Quota errors fall back to local triage. Leave `LLM_API_KEY` empty for fully local processing.

**PagerDuty:** the simulation requires no PagerDuty subscription. Real ingestion and REST actions require an existing account with the necessary webhook/API features; this repository does not provide that subscription. Configure the webhook subscription to send the three supported events to `https://YOUR_HOST/api/webhooks/pagerduty` and copy its signing secret into the host's environment.

### Operational scope

This is a functional single-workspace starter. Shared-token access does not provide per-user audit attribution. Polling and raw payload storage consume database/network quotas; plan retention and backups for real traffic. Free sleeping hosts and opportunistic job recovery do not provide an incident-response SLA. SQL migrations are currently additive bootstrap statements; future schema changes need explicit versioned migrations.
