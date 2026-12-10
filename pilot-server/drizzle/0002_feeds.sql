CREATE TABLE feed_connections (
  id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), store_id TEXT NOT NULL REFERENCES stores(id),
  name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('pos', 'inspection')), currency TEXT,
  dataset TEXT NOT NULL CHECK(dataset IN ('field','sample')), secret_hash TEXT UNIQUE, revoked_at INTEGER, created_at INTEGER NOT NULL,
  UNIQUE(store_id, kind, name)
);
--> statement-breakpoint
CREATE TABLE feed_batches (
  id TEXT PRIMARY KEY, connection_id TEXT NOT NULL REFERENCES feed_connections(id), batch_key TEXT NOT NULL, body_hash TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('csv','push')), received_at INTEGER NOT NULL, count INTEGER NOT NULL, changed INTEGER NOT NULL,
  UNIQUE(connection_id, batch_key)
);
--> statement-breakpoint
CREATE INDEX feed_batches_source_recent ON feed_batches(connection_id, received_at DESC);
--> statement-breakpoint
CREATE TABLE feed_records (
  connection_id TEXT NOT NULL REFERENCES feed_connections(id), external_id TEXT NOT NULL, day TEXT NOT NULL,
  revision INTEGER NOT NULL, payload TEXT NOT NULL, batch_id TEXT NOT NULL REFERENCES feed_batches(id),
  PRIMARY KEY(connection_id, external_id)
);
--> statement-breakpoint
CREATE INDEX feed_records_source_day ON feed_records(connection_id, day);
--> statement-breakpoint
CREATE TABLE model_advice (
  report_id TEXT NOT NULL REFERENCES health_reports(id), finding_key TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES accounts(id),
  model_id TEXT NOT NULL, response TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(report_id, finding_key)
);
