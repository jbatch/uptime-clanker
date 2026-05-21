import type { AdminDiagnostics } from "@uptime-clanker/shared";
import { randomUUID } from "node:crypto";
import type { DatabaseConnection } from "./connection.js";

type WorkerHeartbeatRow = {
  id: string;
  scheduler_tick_at: string;
  worker_tick_at: string;
  due_monitor_count: number;
  checked_monitor_count: number;
};

function statusFromHeartbeat(value: string | null, now: Date) {
  if (!value) {
    return "unknown" as const;
  }

  const ageMs = now.getTime() - new Date(value).getTime();
  return ageMs <= 2 * 60 * 1000 ? ("ok" as const) : ("stale" as const);
}

export class DiagnosticsRepository {
  constructor(private readonly db: DatabaseConnection) {}

  recordWorkerHeartbeat(input: {
    schedulerTickAt: string;
    workerTickAt: string;
    dueMonitorCount: number;
    checkedMonitorCount: number;
  }): void {
    this.db
      .prepare(
        `
          INSERT INTO worker_heartbeats (
            id,
            scheduler_tick_at,
            worker_tick_at,
            due_monitor_count,
            checked_monitor_count
          )
          VALUES (
            @id,
            @schedulerTickAt,
            @workerTickAt,
            @dueMonitorCount,
            @checkedMonitorCount
          )
        `
      )
      .run({
        id: randomUUID(),
        ...input
      });
  }

  getAdminDiagnostics(input: {
    appVersion: string;
    now?: Date;
  }): AdminDiagnostics {
    const now = input.now ?? new Date();
    const heartbeat = this.db
      .prepare(
        `
          SELECT *
          FROM worker_heartbeats
          ORDER BY worker_tick_at DESC
          LIMIT 1
        `
      )
      .get() as WorkerHeartbeatRow | undefined;
    const lastCheck = this.db
      .prepare(
        `
          SELECT MAX(checked_at) AS checkedAt
          FROM monitor_checks
        `
      )
      .get() as { checkedAt: string | null };
    const failedSince = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const failedNotifications = this.db
      .prepare(
        `
          SELECT COUNT(*) AS count
          FROM notification_deliveries
          WHERE status = 'failed' AND attempted_at >= ?
        `
      )
      .get(failedSince.toISOString()) as { count: number };

    return {
      appVersion: input.appVersion,
      databaseReachable: true,
      schedulerStatus: statusFromHeartbeat(
        heartbeat?.scheduler_tick_at ?? null,
        now
      ),
      workerStatus: statusFromHeartbeat(heartbeat?.worker_tick_at ?? null, now),
      lastSchedulerTickAt: heartbeat?.scheduler_tick_at ?? null,
      lastWorkerTickAt: heartbeat?.worker_tick_at ?? null,
      lastCompletedCheckAt: lastCheck.checkedAt,
      failedNotificationsLast24h: failedNotifications.count
    };
  }
}
