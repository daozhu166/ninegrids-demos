CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE regions (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), name TEXT NOT NULL, UNIQUE(brand_id, name));
--> statement-breakpoint
CREATE TABLE stores (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), region_id TEXT NOT NULL REFERENCES regions(id), name TEXT NOT NULL, UNIQUE(region_id, name));
--> statement-breakpoint
CREATE TABLE accounts (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('hq','regional','store')), scope TEXT, active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE bootstrap_claims (code TEXT PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE invites (token TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), email TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('regional','store')), scope TEXT NOT NULL, expires INTEGER NOT NULL, used_by TEXT);
--> statement-breakpoint
CREATE TABLE tasks (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), store_id TEXT NOT NULL REFERENCES stores(id), title TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL, due TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('assigned','submitted','returned','closed')), revision INTEGER NOT NULL, last_event TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE events (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id), revision INTEGER NOT NULL, status TEXT NOT NULL, account_id TEXT NOT NULL REFERENCES accounts(id), note TEXT, media_type TEXT, media BLOB, at INTEGER NOT NULL, UNIQUE(task_id, revision));
--> statement-breakpoint
CREATE TABLE login_limits (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX tasks_by_store ON tasks(brand_id, store_id, updated_at);
--> statement-breakpoint
CREATE INDEX sessions_by_account ON sessions(account_id, expires);
--> statement-breakpoint
CREATE INDEX invites_by_brand ON invites(brand_id, expires);
