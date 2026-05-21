import {
  migrate,
  MonitorRepository,
  openDatabase
} from "@uptime-clanker/storage";
import { runHttpsCheck } from "./checker.js";
import { readWorkerConfig } from "./config.js";
import { performWorkerTick } from "./tick.js";

const config = readWorkerConfig();
const db = openDatabase(config.databasePath);
migrate(db);
const monitors = new MonitorRepository(db);

async function tick() {
  const result = await performWorkerTick(monitors, runHttpsCheck);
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
