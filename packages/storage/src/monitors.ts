import {
  applyCheckOutcome,
  calculateUptimeMetric,
  type CheckOutcome,
  type CreateMonitorRequest,
  type Incident,
  type Monitor,
  type MonitorCheck,
  type MonitorIntervalSeconds,
  type MonitorStatus,
  type UptimeMetric,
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

type IncidentRow = {
  id: string;
  monitor_id: string;
  owner_user_id: string;
  status: Incident["status"];
  started_at: string;
  resolved_at: string | null;
  duration_seconds: number | null;
  failure_reason: string | null;
  resolution_reason: string | null;
  private_note: string | null;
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

function mapIncident(row: IncidentRow): Incident {
  return {
    id: row.id,
    monitorId: row.monitor_id,
    ownerUserId: row.owner_user_id,
    status: row.status,
    startedAt: row.started_at,
    resolvedAt: row.resolved_at,
    durationSeconds: row.duration_seconds,
    failureReason: row.failure_reason,
    resolutionReason: row.resolution_reason,
    privateNote: row.private_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function durationSeconds(startedAt: string, resolvedAt: string): number {
  return Math.max(
    0,
    Math.round(
      (new Date(resolvedAt).getTime() - new Date(startedAt).getTime()) / 1000
    )
  );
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

  listChecksSince(monitorId: string, since: string | null): MonitorCheck[] {
    const rows = this.db
      .prepare(
        `
          SELECT * FROM monitor_checks
          WHERE monitor_id = @monitorId
            AND (@since IS NULL OR checked_at >= @since)
          ORDER BY checked_at DESC
        `
      )
      .all({ monitorId, since }) as MonitorCheckRow[];

    return rows.map(mapMonitorCheck);
  }

  listRecentIncidents(monitorId: string, limit = 20): Incident[] {
    const rows = this.db
      .prepare(
        `
          SELECT * FROM incidents
          WHERE monitor_id = @monitorId
          ORDER BY started_at DESC
          LIMIT @limit
        `
      )
      .all({ monitorId, limit }) as IncidentRow[];

    return rows.map(mapIncident);
  }

  listIncidentsForUser(input: {
    userId: string;
    isAdmin: boolean;
    limit?: number;
  }): Incident[] {
    const rows = this.db
      .prepare(
        `
          SELECT incidents.*
          FROM incidents
          JOIN monitors ON monitors.id = incidents.monitor_id
          WHERE monitors.deleted_at IS NULL
            AND (@isAdmin = 1 OR incidents.owner_user_id = @userId)
          ORDER BY incidents.started_at DESC
          LIMIT @limit
        `
      )
      .all({
        userId: input.userId,
        isAdmin: input.isAdmin ? 1 : 0,
        limit: input.limit ?? 100
      }) as IncidentRow[];

    return rows.map(mapIncident);
  }

  findIncidentForUser(input: {
    incidentId: string;
    userId: string;
    isAdmin: boolean;
  }): Incident | null {
    const row = this.db
      .prepare(
        `
          SELECT incidents.*
          FROM incidents
          JOIN monitors ON monitors.id = incidents.monitor_id
          WHERE incidents.id = @incidentId
            AND monitors.deleted_at IS NULL
            AND (@isAdmin = 1 OR incidents.owner_user_id = @userId)
        `
      )
      .get({
        incidentId: input.incidentId,
        userId: input.userId,
        isAdmin: input.isAdmin ? 1 : 0
      }) as IncidentRow | undefined;

    return row ? mapIncident(row) : null;
  }

  findOpenIncident(monitorId: string): Incident | null {
    const row = this.db
      .prepare(
        `
          SELECT * FROM incidents
          WHERE monitor_id = ? AND status = 'open'
        `
      )
      .get(monitorId) as IncidentRow | undefined;

    return row ? mapIncident(row) : null;
  }

  updateIncidentPrivateNote(input: {
    incidentId: string;
    privateNote: string | null;
    updatedAt?: string;
  }): Incident | null {
    const updatedAt = input.updatedAt ?? new Date().toISOString();

    this.db
      .prepare(
        `
          UPDATE incidents
          SET private_note = @privateNote,
              updated_at = @updatedAt
          WHERE id = @incidentId
        `
      )
      .run({
        incidentId: input.incidentId,
        privateNote: input.privateNote,
        updatedAt
      });

    const row = this.db
      .prepare("SELECT * FROM incidents WHERE id = ?")
      .get(input.incidentId) as IncidentRow | undefined;

    return row ? mapIncident(row) : null;
  }

  getMonitorMetrics(input: {
    monitorId: string;
    now?: Date;
  }): UptimeMetric[] {
    const now = input.now ?? new Date();
    const thirtyDaysAgo = new Date(
      now.getTime() - 30 * 24 * 60 * 60 * 1000
    ).toISOString();
    const checks = this.listChecksSince(input.monitorId, thirtyDaysAgo);

    return (["24h", "7d", "30d", "all"] as const).map((window) =>
      calculateUptimeMetric({
        window,
        checks:
          window === "all"
            ? this.listChecksSince(input.monitorId, null)
            : checks,
        now
      })
    );
  }

  recordCheckResult(input: {
    monitor: Monitor;
    outcome: CheckOutcome;
    checkedAt?: string;
  }): {
    monitor: Monitor;
    check: MonitorCheck;
    openedIncident: Incident | null;
    resolvedIncident: Incident | null;
  } {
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

    let openedIncident: Incident | null = null;
    let resolvedIncident: Incident | null = null;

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

      if (nextState.openedIncident) {
        const incidentId = randomUUID();
        this.db
          .prepare(
            `
              INSERT INTO incidents (
                id,
                monitor_id,
                owner_user_id,
                status,
                started_at,
                failure_reason,
                created_at,
                updated_at
              )
              VALUES (
                @id,
                @monitorId,
                @ownerUserId,
                'open',
                @startedAt,
                @failureReason,
                @startedAt,
                @startedAt
              )
            `
          )
          .run({
            id: incidentId,
            monitorId: input.monitor.id,
            ownerUserId: input.monitor.ownerUserId,
            startedAt: checkedAt,
            failureReason: input.outcome.error
          });
        const row = this.db
          .prepare("SELECT * FROM incidents WHERE id = ?")
          .get(incidentId) as IncidentRow;
        openedIncident = mapIncident(row);
      }

      if (nextState.resolvedIncident) {
        const openIncident = this.db
          .prepare(
            `
              SELECT * FROM incidents
              WHERE monitor_id = ? AND status = 'open'
            `
          )
          .get(input.monitor.id) as IncidentRow | undefined;

        if (openIncident) {
          const resolutionReason =
            input.outcome.statusCode === 200
              ? "HTTP 200"
              : "Monitor recovered";
          this.db
            .prepare(
              `
                UPDATE incidents
                SET status = 'resolved',
                    resolved_at = @resolvedAt,
                    duration_seconds = @durationSeconds,
                    resolution_reason = @resolutionReason,
                    updated_at = @resolvedAt
                WHERE id = @incidentId
              `
            )
            .run({
              incidentId: openIncident.id,
              resolvedAt: checkedAt,
              durationSeconds: durationSeconds(openIncident.started_at, checkedAt),
              resolutionReason
            });
          const row = this.db
            .prepare("SELECT * FROM incidents WHERE id = ?")
            .get(openIncident.id) as IncidentRow;
          resolvedIncident = mapIncident(row);
        }
      }
    });

    transaction();

    const monitor = this.findById(input.monitor.id);

    if (!monitor) {
      throw new Error("Monitor disappeared after recording check result");
    }

    return { monitor, check, openedIncident, resolvedIncident };
  }
}
