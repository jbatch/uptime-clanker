import {
  migrate,
  DiagnosticsRepository,
  MonitorRepository,
  NotificationRepository,
  openDatabase
} from "@uptime-clanker/storage";
import { runHttpsCheck } from "./checker.js";
import { readWorkerConfig } from "./config.js";
import { createNotificationDispatcher } from "./notifications.js";
import { performWorkerTick } from "./tick.js";

const config = readWorkerConfig();
const db = openDatabase(config.databasePath);
migrate(db);
const monitors = new MonitorRepository(db);
const notifications = new NotificationRepository(db);
const diagnostics = new DiagnosticsRepository(db);
const notificationDispatcher = createNotificationDispatcher({
  notifications,
  config
});

async function tick() {
  const result = await performWorkerTick(
    monitors,
    runHttpsCheck,
    new Date(),
    notificationDispatcher
  );
  diagnostics.recordWorkerHeartbeat({
    schedulerTickAt: result.checkedAt,
    workerTickAt: new Date().toISOString(),
    dueMonitorCount: result.dueMonitorCount,
    checkedMonitorCount: result.checkedMonitorCount
  });
  console.log(
    `[worker] ${result.checkedAt}: checked ${result.checkedMonitorCount}/${result.dueMonitorCount} due monitor(s)`
  );
}

await tick();
setInterval(() => {
  tick().catch((err: unknown) => {
    console.error("[worker] tick failed", err);
  });
}, config.pollIntervalMs);
