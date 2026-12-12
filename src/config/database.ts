import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS endpoints (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT NOT NULL, method TEXT NOT NULL,
      expected_status INTEGER NOT NULL, interval_seconds INTEGER NOT NULL, timeout_ms INTEGER NOT NULL,
      degraded_after_ms INTEGER NOT NULL, enabled INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      next_check_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS checks (
      id TEXT PRIMARY KEY, endpoint_id TEXT NOT NULL REFERENCES endpoints(id) ON DELETE CASCADE,
      endpoint_name TEXT NOT NULL, url TEXT NOT NULL, method TEXT NOT NULL, expected_status INTEGER NOT NULL,
      revision INTEGER NOT NULL, status TEXT NOT NULL, response_time_ms REAL NOT NULL,
      status_code INTEGER, success INTEGER NOT NULL, error TEXT, checked_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS checks_endpoint_time ON checks(endpoint_id, checked_at DESC);
    CREATE INDEX IF NOT EXISTS checks_time ON checks(checked_at DESC);
    CREATE INDEX IF NOT EXISTS endpoints_due ON endpoints(enabled, next_check_at);`);
  return database;
}
