import {
  applyCheckOutcome,
  type CheckOutcome,
  type CreateMonitorRequest,
  type Monitor,
  type MonitorCheck,
  type MonitorIntervalSeconds,
  type MonitorStatus,
  type UpdateMonitorRequest
} from "@uptime-clanker/shared";
import { randomUUID } from "node:crypto";
import type { DatabaseConnection } from "./connection.js";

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
  deleted_at: string | null;
};

type MonitorCheckRow = {
  id: string;
  monitor_id: string;
  checked_at: string;
  ok: 0 | 1;
  status_code: number | null;
  response_time_ms: number | null;
  error: string | null;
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

function mapMonitorCheck(row: MonitorCheckRow): MonitorCheck {
  return {
    id: row.id,
    monitorId: row.monitor_id,
    checkedAt: row.checked_at,
    ok: row.ok === 1,
    statusCode: row.status_code,
    responseTimeMs: row.response_time_ms,
    error: row.error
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
        `
          SELECT * FROM monitors
          WHERE owner_user_id = ? AND deleted_at IS NULL
          ORDER BY created_at ASC
        `
      )
      .all(userId) as MonitorRow[];
    return rows.map(mapMonitor);
  }

  listAll(): Monitor[] {
    const rows = this.db
      .prepare(
        `
          SELECT * FROM monitors
          WHERE deleted_at IS NULL
          ORDER BY created_at ASC
        `
      )
      .all() as MonitorRow[];
    return rows.map(mapMonitor);
  }

  findById(id: string): Monitor | null {
    const row = this.db
      .prepare("SELECT * FROM monitors WHERE id = ? AND deleted_at IS NULL")
      .get(id) as MonitorRow | undefined;
    return row ? mapMonitor(row) : null;
  }

  findForUser(input: {
    monitorId: string;
    userId: string;
    isAdmin: boolean;
  }): Monitor | null {
    const monitor = this.findById(input.monitorId);

    if (!monitor) {
      return null;
    }

    if (!input.isAdmin && monitor.ownerUserId !== input.userId) {
      return null;
    }

    return monitor;
  }

  update(
    monitorId: string,
    input: UpdateMonitorRequest & { updatedAt?: string }
  ): Monitor | null {
    const existing = this.findById(monitorId);

    if (!existing) {
      return null;
    }

    const next = {
      name: input.name ?? existing.name,
      url: input.url ?? existing.url,
      intervalSeconds: input.intervalSeconds ?? existing.intervalSeconds,
      timeoutSeconds: input.timeoutSeconds ?? existing.timeoutSeconds,
      failureThreshold: input.failureThreshold ?? existing.failureThreshold,
      recoveryThreshold: input.recoveryThreshold ?? existing.recoveryThreshold,
      enabled: input.enabled ?? existing.enabled,
      status:
        input.enabled === false
          ? "paused"
          : existing.status === "paused" && input.enabled === true
            ? "unknown"
            : existing.status,
      updatedAt: input.updatedAt ?? new Date().toISOString()
    };

    this.db
      .prepare(
        `
          UPDATE monitors
          SET
            name = @name,
            url = @url,
            interval_seconds = @intervalSeconds,
            timeout_seconds = @timeoutSeconds,
            failure_threshold = @failureThreshold,
            recovery_threshold = @recoveryThreshold,
            enabled = @enabled,
            status = @status,
            updated_at = @updatedAt
          WHERE id = @monitorId
        `
      )
      .run({
        monitorId,
        ...next,
        enabled: next.enabled ? 1 : 0
      });

    return this.findById(monitorId);
  }

  softDelete(monitorId: string, deletedAt = new Date().toISOString()): boolean {
    const result = this.db
      .prepare(
        `
          UPDATE monitors
          SET deleted_at = @deletedAt,
              enabled = 0,
              status = 'paused',
              updated_at = @deletedAt
          WHERE id = @monitorId AND deleted_at IS NULL
        `
      )
      .run({ monitorId, deletedAt });

    return result.changes > 0;
  }

  listDue(now = new Date()): Monitor[] {
    const rows = this.db
      .prepare(
        `
          SELECT * FROM monitors
          WHERE enabled = 1
            AND deleted_at IS NULL
            AND (
              last_checked_at IS NULL
              OR datetime(last_checked_at, '+' || interval_seconds || ' seconds') <= datetime(@now)
            )
          ORDER BY COALESCE(last_checked_at, created_at) ASC
        `
      )
      .all({ now: now.toISOString() }) as MonitorRow[];

    return rows.map(mapMonitor);
  }

  listRecentChecks(monitorId: string, limit = 50): MonitorCheck[] {
    const rows = this.db
      .prepare(
        `
          SELECT * FROM monitor_checks
          WHERE monitor_id = @monitorId
          ORDER BY checked_at DESC
          LIMIT @limit
        `
      )
      .all({ monitorId, limit }) as MonitorCheckRow[];

    return rows.map(mapMonitorCheck);
  }

  recordCheckResult(input: {
    monitor: Monitor;
    outcome: CheckOutcome;
    checkedAt?: string;
  }): { monitor: Monitor; check: MonitorCheck } {
    const checkedAt = input.checkedAt ?? new Date().toISOString();
    const nextState = applyCheckOutcome(
      {
        status: input.monitor.status,
        consecutiveSuccesses: input.monitor.consecutiveSuccesses,
        consecutiveFailures: input.monitor.consecutiveFailures,
        failureThreshold: input.monitor.failureThreshold,
        recoveryThreshold: input.monitor.recoveryThreshold
      },
      input.outcome
    );
    const check: MonitorCheck = {
      id: randomUUID(),
      monitorId: input.monitor.id,
      checkedAt,
      ok: input.outcome.ok,
      statusCode: input.outcome.statusCode,
      responseTimeMs: input.outcome.responseTimeMs,
      error: input.outcome.error
    };

    const transaction = this.db.transaction(() => {
      this.db
        .prepare(
          `
            INSERT INTO monitor_checks (
              id,
              monitor_id,
              checked_at,
              ok,
              status_code,
              response_time_ms,
              error
            )
            VALUES (
              @id,
              @monitorId,
              @checkedAt,
              @ok,
              @statusCode,
              @responseTimeMs,
              @error
            )
          `
        )
        .run({
          ...check,
          ok: check.ok ? 1 : 0
        });

      this.db
        .prepare(
          `
            UPDATE monitors
            SET
              status = @status,
              consecutive_successes = @consecutiveSuccesses,
              consecutive_failures = @consecutiveFailures,
              last_checked_at = @checkedAt,
              last_status_code = @statusCode,
              last_response_time_ms = @responseTimeMs,
              last_error = @error,
              updated_at = @checkedAt
            WHERE id = @monitorId
          `
        )
        .run({
          monitorId: input.monitor.id,
          status: nextState.status,
          consecutiveSuccesses: nextState.consecutiveSuccesses,
          consecutiveFailures: nextState.consecutiveFailures,
          checkedAt,
          statusCode: input.outcome.statusCode,
          responseTimeMs: input.outcome.responseTimeMs,
          error: input.outcome.error
        });
    });

    transaction();

    const monitor = this.findById(input.monitor.id);

    if (!monitor) {
      throw new Error("Monitor disappeared after recording check result");
    }

    return { monitor, check };
  }
}
