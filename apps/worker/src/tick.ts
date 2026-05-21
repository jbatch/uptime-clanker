export type DueMonitorStore = {
  countDueMonitors(): Promise<number>;
};

export type WorkerTickResult = {
  checkedAt: string;
  dueMonitorCount: number;
};

export async function performWorkerTick(
  store: DueMonitorStore,
  now = new Date()
): Promise<WorkerTickResult> {
  return {
    checkedAt: now.toISOString(),
    dueMonitorCount: await store.countDueMonitors()
  };
}
