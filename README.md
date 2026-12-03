# Signalroom

A deployment-aware incident workspace built with Next.js App Router, TypeScript, React, SQLite/PostgreSQL and optional Gemini triage. Local simulation runs without an account, external database, API key, or paid service.

## Current status

Signalroom currently runs on realistic simulated deployment incidents. Simulation exercises the same dashboard, database, AI-triage, timeline and report-export flow, but it does not represent live PagerDuty data and it never sends external notifications. Real-time PagerDuty ingestion, Slack notifications and outgoing PagerDuty alerts are planned integrations and will be added in a future release. The configuration variables and implementation notes below document the intended integration surface; they should not be read as proof that a live provider connection is currently active.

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
| `LLM_MODEL` | Defaults to `gemini-3.5-flash-lite`; select an available structured-output model for your account. |
| `DASHBOARD_TOKEN` | Optional long random automation Bearer token; not used for browser login. |
| `ENABLE_SIMULATION` | Simulation is always enabled in development. Set `true` to enable it in production demos. |

Browser login/signup uses real Supabase Auth accounts, verified server-side on each request. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `AUTH_ALLOWED_EMAILS`. Access uses an HttpOnly, SameSite=Strict cookie (Secure in production), expiring after at most one hour; sign in again when it expires. Invited accounts share this single workspace and permissions. There is no tenant isolation, password-reset UI or refresh-token flow. Optional CLI access uses `Authorization: Bearer <DASHBOARD_TOKEN>`, attributed to automation.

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
- An honest empty state, loading/error feedback, email/password login and a simulation modal.

The feed shows the latest 200 incidents; filters and counts apply to that window. Checklist ticks are temporary browser state, not persisted incident actions. Simulation uses the same validation, database and triage pipeline as signed webhooks, behind dashboard authentication; the separate dev endpoint intentionally bypasses webhook signing. The CLI example below tests the actual signed endpoint.

## 5. Setup and local testing

Use Node.js 24 LTS (minimum 22.13) and npm. SQLite is built into Node, so no database installation is needed.

```sh
npm ci
npm run dev
```

Configure real account authentication using the setup section below, then open [http://localhost:3000](http://localhost:3000) and sign up. For Gemini-generated simulations set `LLM_API_KEY` and restart the server. Generated evidence and its triage pass through the existing incident pipeline; provider failures are displayed explicitly.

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

**Vercel + free PostgreSQL:** import the repository as a Next.js project, select Node 24, use `npm ci` / `npm run build`, and set `DATABASE_URL` to an external PostgreSQL connection string (for example Neon), the Supabase authentication variables and `PAGERDUTY_WEBHOOK_SECRET`. Add optional integration variables. SQLite is rejected on Vercel because its filesystem is not persistent. Set `ENABLE_SIMULATION=true` for a demo. The schema initializes on first access; the database role needs table creation rights. Check [Vercel Hobby terms and limits](https://vercel.com/docs/plans/hobby) and [Neon's free allocation](https://neon.com/pricing) for suitability before using an organizational on-call workload.

**Render + free PostgreSQL:** use the included `render.yaml` Blueprint or create a Node web service with build `npm ci && npm run build` and start `npm start -- --hostname 0.0.0.0 --port $PORT`. Set an external PostgreSQL URL, preferably a persistent free provider, and the environment variables above. Configure the Supabase variables in Render environment settings. Free web instances sleep and have ephemeral storage; free Render Postgres expires. This affects webhook timeliness and makes the free tier a demo option, not a reliable production on-call backend. See [Render free-tier limits](https://render.com/docs/free).

**AWS:** the included Dockerfile supports a Node container on an existing EC2 host. Build `docker build -t signalroom .` and run with a production environment file, external PostgreSQL and an HTTPS reverse proxy forwarding the original Host header. For example `docker run -d --name signalroom --restart unless-stopped --env-file .env.production -p 127.0.0.1:3000:3000 signalroom`. Configure HTTPS on the host and expose the reverse proxy, not the bare Node port. AWS deployment is portable but requires host/network/TLS setup. The [AWS Free Tier](https://aws.amazon.com/free/) is eligibility/credit/time limited; this is not a guaranteed permanently free AWS service. Do not enable paid resources assuming they are free.

**Gemini:** choose a model and account eligible for the [Gemini API free tier](https://ai.google.dev/gemini-api/docs/pricing), avoid enabling paid billing if zero spend is required, and review the provider's data-use terms before sending incident logs. Quota errors fall back to local triage. Leave `LLM_API_KEY` empty for fully local processing.

**PagerDuty:** the simulation requires no PagerDuty subscription. Real ingestion and REST actions require an existing account with the necessary webhook/API features; this repository does not provide that subscription. Configure the webhook subscription to send the three supported events to `https://YOUR_HOST/api/webhooks/pagerduty` and copy its signing secret into the host's environment.

### Operational scope

This is a functional single-workspace starter. New responder actions include the authenticated email in the timeline. Polling and raw payload storage consume database/network quotas; plan retention and backups for real traffic. Free sleeping hosts and opportunistic job recovery do not provide an incident-response SLA. SQL migrations are currently additive bootstrap statements; future schema changes need explicit versioned migrations.

### Gemini-generated simulations and responder tools

The dashboard's Gemini test evidence toggle defaults on. Set `LLM_API_KEY` and `LLM_MODEL` in the server environment and restart/redeploy. Single or four-incident simulation first asks Gemini for validated fictional logs, impact and deployment metadata; the triage job makes a separate Gemini call for the brief, ranked hypotheses and next steps. Generated evidence is labeled fictional. Generation errors never silently substitute fixtures. Turn the toggle off for deterministic offline test cases. Triage retains its explicitly labeled fallback on provider failures. No API key is included in client code.

The incident panel shows the suspect deployment and evidence source. Real events should include `deployment_version`, `commit_sha`, `deployed_at`, and `commit_url` (or `repository_url`) in custom details. Correlation is a hypothesis, not proof. Generated fictional commits intentionally have no real repository link.

Use j/k to navigate the filtered list and a to acknowledge; shortcuts are inactive while editing controls or viewing the simulation dialog. Search, SEV1–3 filters and named saved filters are available. Saved filters stay in this browser. Severity uses supplied custom details; otherwise high urgency maps to SEV2 and low to SEV3. Assign and escalation flags persist locally; they do not send pages. Acknowledge and resolve retain optional PagerDuty syncing.

## Planned real accounts, notifications and real data setup

The following setup describes the planned provider connections. It is not required for the current simulation demo and does not make the current demo produce live PagerDuty data or real-time notifications until the provider adapters are released and verified.

1. **Create a Supabase Free project for authentication.** In Authentication, enable the Email provider and keep email confirmation enabled. Under URL Configuration, set Site URL to your app's URL (use `http://localhost:3000` while developing, your HTTPS deployment URL when hosted). Copy the project URL and anon API key from the project settings. Never use a service-role key here. See [Supabase password authentication](https://supabase.com/docs/guides/auth/passwords).
2. **Set server environment variables.** Copy `.env.example` to `.env.local` only if you do not already have that file. Preserve existing values. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `AUTH_ALLOWED_EMAILS=you@example.com,teammate@example.com`. These emails are invitations to the shared incident workspace. To let any Supabase-confirmed email create an account, set `AUTH_ALLOWED_EMAILS=*`; this makes the workspace public to anyone who can register, so use it only for a controlled demo. The app does not store passwords: Supabase manages the accounts. The existing Neon database can remain your incident database; Supabase is used for authentication.
3. **Start and create an account.** Run `npm ci`, then `npm run dev`. Open `/login`, choose Create an account, use an allowed email and a password of at least 12 characters. Confirm the email, then sign in. Supabase's default email sender only sends to project organization members and has very low limits. For other responders configure custom SMTP in Supabase; the app allowlist alone does not enable email delivery. See [email delivery restrictions](https://supabase.com/docs/guides/auth/auth-smtp). Sessions expire after at most one hour and require another sign-in.
4. **Deploy the app.** Import the GitHub repository into Vercel or Render using the deployment instructions above. Set `DATABASE_URL` to your Neon PostgreSQL connection string, all three authentication variables, `PAGERDUTY_WEBHOOK_SECRET` and `LLM_API_KEY`. Set `ENABLE_SIMULATION=false` for a real workspace. Restart locally or redeploy after environment changes. Database tables are created automatically on first use.
5. **Connect real PagerDuty events.** Create a webhook subscription in PagerDuty pointing to `https://YOUR_HOST/api/webhooks/pagerduty`. Subscribe to `incident.triggered`, `incident.acknowledged` and `incident.resolved`. Copy that subscription's signing secret into `PAGERDUTY_WEBHOOK_SECRET` and redeploy. A public HTTPS address is required; PagerDuty cannot reach localhost directly. To synchronize acknowledge/resolve actions, also set `PAGERDUTY_API_KEY` and `PAGERDUTY_FROM_EMAIL`. Without these, status actions remain local. Assignment and escalation currently record local responder intent; they do not reassign or escalate in PagerDuty.
6. **Include deployment evidence in the upstream alert.** Send deployment version, commit SHA, deployment timestamp, repository/commit/PR/rollback URLs and relevant error logs as custom details. The dashboard can only correlate evidence actually delivered in the webhook; it does not automatically discover your repository or fetch omitted logs. Trigger a controlled test from your monitoring integration and verify the incident appears, the raw payload contains your details and the AI source is Gemini. A signed test payload checks transport but is still test evidence.
7. **Enable Gemini.** Create an API key in Google AI Studio and set `LLM_API_KEY`. Select a model available within your account's free quota using `LLM_MODEL`. Real alerts are analyzed automatically. If Gemini fails, the dashboard labels its local fallback explicitly. Review [Gemini pricing and data-use terms](https://ai.google.dev/gemini-api/docs/pricing) before sending production logs: free-tier content may be used to improve Google's products.
8. **Enable Slack notifications.** Create a Slack app in your workspace, enable Incoming Webhooks, add a webhook for the desired channel, and set `SLACK_WEBHOOK_URL` on the app server. Redeploy. On a real incident, Notify Slack sends its title, service, status and assignee, and records the delivery attempt in the timeline. See [Slack incoming webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/).
9. **Enable outgoing PagerDuty notifications if wanted.** Add an Events API v2 integration to the destination PagerDuty service and copy its integration/routing key into `PAGERDUTY_ROUTING_KEY`. This is different from the REST API key and webhook signing secret. Notify PagerDuty can create a separate alert and page responders; repeated sends use a stable deduplication key. Sending after resolution resolves that outgoing alert. Notifications are manual, not automatic, and simulated incidents cannot send them. Do not repeatedly retry an uncertain timeout without checking the provider.
10. **Use the timeline and export.** Open an incident to see received webhook events plus newly recorded status changes, assignment, escalation and notification attempts with actor attribution. Existing historical actions cannot be reconstructed. Choose Export incident report to download Markdown with the stored triage, deployment details, suggestions and timeline. Active incidents are marked draft; hypotheses and suggested actions are not presented as proven causes or completed mitigations. This export uses the stored summary and makes no extra LLM call.

### What can stay free?

For a small personal project, use [Supabase Free](https://supabase.com/pricing) for accounts, [Neon Free](https://neon.com/pricing) for incident data and an eligible Gemini free model. [Vercel Hobby](https://vercel.com/docs/plans/hobby) is for personal, non-commercial use; [Render Free](https://render.com/docs/free) sleeps and is not intended for production workloads. Provider quotas and plan eligibility apply. Slack app installation requires workspace permission. PagerDuty webhook/API availability depends on your account and plan; check [PagerDuty pricing](https://www.pagerduty.com/pricing/) rather than assuming every integration is included free. You can test the application without a paid PagerDuty subscription, but cannot promise reliable business on-call infrastructure at zero cost.

Authentication and notification tests mock the providers, so they send no real messages or pages. Run `npm test`, `npm run build`, and `npx tsx scripts/smoke.ts` to verify the local implementation. Live account confirmation, Slack delivery and PagerDuty paging need your configured accounts and an intentional live test.
