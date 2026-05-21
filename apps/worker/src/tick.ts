import type { CheckOutcome, Monitor } from "@uptime-clanker/shared";
import type { MonitorRepository } from "@uptime-clanker/storage";

export type HttpsChecker = (monitor: Monitor) => Promise<CheckOutcome>;

export type WorkerTickResult = {
  checkedAt: string;
  dueMonitorCount: number;
  checkedMonitorCount: number;
};

export async function performWorkerTick(
  monitors: MonitorRepository,
  checker: HttpsChecker,
  now = new Date()
): Promise<WorkerTickResult> {
  const dueMonitors = monitors.listDue(now);

  for (const monitor of dueMonitors) {
    const outcome = await checker(monitor);
    monitors.recordCheckResult({
      monitor,
      outcome,
      checkedAt: now.toISOString()
    });
  }

  return {
    checkedAt: now.toISOString(),
    dueMonitorCount: dueMonitors.length,
    checkedMonitorCount: dueMonitors.length
  };
}
