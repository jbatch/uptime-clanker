import type { CheckOutcome, Monitor } from "@uptime-clanker/shared";
import type { MonitorRepository } from "@uptime-clanker/storage";
import type { NotificationDispatcher } from "./notifications.js";

export type HttpsChecker = (monitor: Monitor) => Promise<CheckOutcome>;

export type WorkerTickResult = {
  checkedAt: string;
  dueMonitorCount: number;
  checkedMonitorCount: number;
};

export async function performWorkerTick(
  monitors: MonitorRepository,
  checker: HttpsChecker,
  now = new Date(),
  notifications?: NotificationDispatcher
): Promise<WorkerTickResult> {
  const dueMonitors = monitors.listDue(now);

  for (const monitor of dueMonitors) {
    const outcome = await checker(monitor);
    const result = monitors.recordCheckResult({
      monitor,
      outcome,
      checkedAt: now.toISOString()
    });

    if (notifications && result.openedIncident) {
      await notifications({
        monitor: result.monitor,
        incident: result.openedIncident,
        eventType: "monitor_down"
      });
    }

    if (notifications && result.resolvedIncident) {
      await notifications({
        monitor: result.monitor,
        incident: result.resolvedIncident,
        eventType: "monitor_recovered"
      });
    }
  }

  return {
    checkedAt: now.toISOString(),
    dueMonitorCount: dueMonitors.length,
    checkedMonitorCount: dueMonitors.length
  };
}
