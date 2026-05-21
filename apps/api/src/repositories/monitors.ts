import type {
  CreateMonitorRequest,
  Monitor,
  MonitorIntervalSeconds,
  MonitorStatus
} from "@uptime-clanker/shared";
import type { DatabaseConnection } from "../db/connection.js";

type MonitorRow = {
  id: string;
  owner_user_id: string;
  name: string;
  url: string;
  interval_seconds: MonitorIntervalSeconds;
  timeout_seconds: number;
  failure_threshold: number;
  recovery_threshold: number;
  status: MonitorStatus;
  enabled: 0 | 1;
  consecutive_successes: number;
  consecutive_failures: number;
  last_checked_at: string | null;
  last_status_code: number | null;
  last_response_time_ms: number | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

function mapMonitor(row: MonitorRow): Monitor {
  return {
    id: row.id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    url: row.url,
    intervalSeconds: row.interval_seconds,
    timeoutSeconds: row.timeout_seconds,
    failureThreshold: row.failure_threshold,
    recoveryThreshold: row.recovery_threshold,
    status: row.status,
    enabled: row.enabled === 1,
    consecutiveSuccesses: row.consecutive_successes,
    consecutiveFailures: row.consecutive_failures,
    lastCheckedAt: row.last_checked_at,
    lastStatusCode: row.last_status_code,
    lastResponseTimeMs: row.last_response_time_ms,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class MonitorRepository {
  constructor(private readonly db: DatabaseConnection) {}

  create(
    input: CreateMonitorRequest & { id: string; ownerUserId: string }
  ): Monitor {
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
          INSERT INTO monitors (
            id,
            owner_user_id,
            name,
            url,
            interval_seconds,
            timeout_seconds,
            failure_threshold,
            recovery_threshold,
            status,
            enabled,
            created_at,
            updated_at
          )
          VALUES (
            @id,
            @ownerUserId,
            @name,
            @url,
            @intervalSeconds,
            @timeoutSeconds,
            @failureThreshold,
            @recoveryThreshold,
            'unknown',
            1,
            @now,
            @now
          )
        `
      )
      .run({ ...input, now });

    return {
      id: input.id,
      ownerUserId: input.ownerUserId,
      name: input.name,
      url: input.url,
      intervalSeconds: input.intervalSeconds,
      timeoutSeconds: input.timeoutSeconds,
      failureThreshold: input.failureThreshold,
      recoveryThreshold: input.recoveryThreshold,
      status: "unknown",
      enabled: true,
      consecutiveSuccesses: 0,
      consecutiveFailures: 0,
      lastCheckedAt: null,
      lastStatusCode: null,
      lastResponseTimeMs: null,
      lastError: null,
      createdAt: now,
      updatedAt: now
    };
  }

  listForUser(userId: string): Monitor[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM monitors WHERE owner_user_id = ? ORDER BY created_at ASC"
      )
      .all(userId) as MonitorRow[];
    return rows.map(mapMonitor);
  }

  listAll(): Monitor[] {
    const rows = this.db
      .prepare("SELECT * FROM monitors ORDER BY created_at ASC")
      .all() as MonitorRow[];
    return rows.map(mapMonitor);
  }
}
