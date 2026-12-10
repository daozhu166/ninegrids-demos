CREATE TABLE health_reports (
  id TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL REFERENCES brands(id),
  store_id TEXT NOT NULL REFERENCES stores(id),
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  source TEXT NOT NULL,
  dataset TEXT NOT NULL CHECK(dataset IN ('field','sample')),
  snapshot TEXT NOT NULL,
  task_id TEXT REFERENCES tasks(id),
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX health_by_store ON health_reports(brand_id, store_id, dataset, source, end_day DESC, created_at DESC);
--> statement-breakpoint
CREATE INDEX health_by_task ON health_reports(task_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE health_drafts (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES health_reports(id),
  finding_key TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  task_id TEXT UNIQUE REFERENCES tasks(id),
  dismissed_at INTEGER,
  created_by TEXT NOT NULL REFERENCES accounts(id),
  created_at INTEGER NOT NULL,
  UNIQUE(report_id, finding_key)
);
