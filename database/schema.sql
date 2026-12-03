CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('triggered','acknowledged','resolved')),
  urgency TEXT NOT NULL CHECK(urgency IN ('high','low')),
  service TEXT NOT NULL,
  triggered_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  assigned_user TEXT NOT NULL,
  url TEXT NOT NULL,
  details TEXT NOT NULL,
  raw_payload TEXT NOT NULL,
  simulated INTEGER NOT NULL DEFAULT 0,
  brief TEXT,
  triage_source TEXT,
  triage_error TEXT,
  latest_job TEXT
);
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  event_type TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL,
  raw_payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS triage_jobs (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL REFERENCES incidents(id),
  created_at TEXT NOT NULL,
  lease_until TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','running','done')),
  lease_token TEXT
);
CREATE INDEX IF NOT EXISTS incidents_time_idx ON incidents(triggered_at);
CREATE INDEX IF NOT EXISTS jobs_state_idx ON triage_jobs(state, lease_until);

CREATE TABLE IF NOT EXISTS incident_activity (id TEXT PRIMARY KEY, incident_id TEXT NOT NULL REFERENCES incidents(id), kind TEXT NOT NULL, description TEXT NOT NULL, actor TEXT NOT NULL, occurred_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS activity_incident_idx ON incident_activity(incident_id,occurred_at);
