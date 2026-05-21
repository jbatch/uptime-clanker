import type { DatabaseConnection } from "./connection.js";

function columnExists(
  db: DatabaseConnection,
  tableName: string,
  columnName: string
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
    name: string;
  }>;
  return rows.some((row) => row.name === columnName);
}

function columnIsRequired(
  db: DatabaseConnection,
  tableName: string,
  columnName: string
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
    name: string;
    notnull: 0 | 1;
  }>;
  return rows.some((row) => row.name === columnName && row.notnull === 1);
}

export function migrate(db: DatabaseConnection): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
      disabled INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      interval_seconds INTEGER NOT NULL,
      timeout_seconds INTEGER NOT NULL,
      failure_threshold INTEGER NOT NULL,
      recovery_threshold INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'unknown',
      enabled INTEGER NOT NULL DEFAULT 1,
      consecutive_successes INTEGER NOT NULL DEFAULT 0,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT,
      last_status_code INTEGER,
      last_response_time_ms INTEGER,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monitor_checks (
      id TEXT PRIMARY KEY,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      checked_at TEXT NOT NULL,
      ok INTEGER NOT NULL,
      status_code INTEGER,
      response_time_ms INTEGER,
      error TEXT
    );

    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
      started_at TEXT NOT NULL,
      resolved_at TEXT,
      duration_seconds INTEGER,
      failure_reason TEXT,
      resolution_reason TEXT,
      private_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      email_enabled INTEGER NOT NULL DEFAULT 0,
      slack_enabled INTEGER NOT NULL DEFAULT 0,
      signal_enabled INTEGER NOT NULL DEFAULT 0,
      email_address TEXT,
      slack_webhook_url TEXT,
      signal_recipient TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notification_deliveries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      monitor_id TEXT REFERENCES monitors(id) ON DELETE CASCADE,
      incident_id TEXT REFERENCES incidents(id) ON DELETE CASCADE,
      channel TEXT NOT NULL CHECK (channel IN ('email', 'slack', 'signal')),
      event_type TEXT NOT NULL CHECK (event_type IN ('monitor_down', 'monitor_recovered', 'test')),
      status TEXT NOT NULL CHECK (status IN ('delivered', 'failed', 'skipped')),
      attempted_at TEXT NOT NULL,
      delivered_at TEXT,
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS worker_heartbeats (
      id TEXT PRIMARY KEY,
      scheduler_tick_at TEXT NOT NULL,
      worker_tick_at TEXT NOT NULL,
      due_monitor_count INTEGER NOT NULL,
      checked_monitor_count INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS monitors_owner_user_id_idx
      ON monitors(owner_user_id);

    CREATE INDEX IF NOT EXISTS monitor_checks_monitor_checked_at_idx
      ON monitor_checks(monitor_id, checked_at DESC);

    CREATE UNIQUE INDEX IF NOT EXISTS incidents_one_open_per_monitor_idx
      ON incidents(monitor_id)
      WHERE status = 'open';

    CREATE INDEX IF NOT EXISTS incidents_owner_user_id_status_idx
      ON incidents(owner_user_id, status, started_at DESC);

    CREATE INDEX IF NOT EXISTS notification_deliveries_user_attempted_idx
      ON notification_deliveries(user_id, attempted_at DESC);

    CREATE INDEX IF NOT EXISTS notification_deliveries_status_attempted_idx
      ON notification_deliveries(status, attempted_at DESC);

    CREATE INDEX IF NOT EXISTS worker_heartbeats_worker_tick_idx
      ON worker_heartbeats(worker_tick_at DESC);
  `);

  if (!columnExists(db, "monitors", "deleted_at")) {
    db.exec("ALTER TABLE monitors ADD COLUMN deleted_at TEXT");
  }

  if (columnIsRequired(db, "notification_deliveries", "monitor_id")) {
    db.exec(`
      ALTER TABLE notification_deliveries RENAME TO notification_deliveries_old;

      CREATE TABLE notification_deliveries (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        monitor_id TEXT REFERENCES monitors(id) ON DELETE CASCADE,
        incident_id TEXT REFERENCES incidents(id) ON DELETE CASCADE,
        channel TEXT NOT NULL CHECK (channel IN ('email', 'slack', 'signal')),
        event_type TEXT NOT NULL CHECK (event_type IN ('monitor_down', 'monitor_recovered', 'test')),
        status TEXT NOT NULL CHECK (status IN ('delivered', 'failed', 'skipped')),
        attempted_at TEXT NOT NULL,
        delivered_at TEXT,
        error_message TEXT
      );

      INSERT INTO notification_deliveries (
        id,
        user_id,
        monitor_id,
        incident_id,
        channel,
        event_type,
        status,
        attempted_at,
        delivered_at,
        error_message
      )
      SELECT
        id,
        user_id,
        monitor_id,
        incident_id,
        channel,
        event_type,
        status,
        attempted_at,
        delivered_at,
        error_message
      FROM notification_deliveries_old;

      DROP TABLE notification_deliveries_old;
    `);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS notification_deliveries_user_attempted_idx
      ON notification_deliveries(user_id, attempted_at DESC);

    CREATE INDEX IF NOT EXISTS notification_deliveries_status_attempted_idx
      ON notification_deliveries(status, attempted_at DESC);
  `);
}
