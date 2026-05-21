import { readWorkerConfig } from "./config.js";
import { performWorkerTick } from "./tick.js";

const config = readWorkerConfig();

const placeholderStore = {
  async countDueMonitors() {
    return 0;
  }
};

async function tick() {
  const result = await performWorkerTick(placeholderStore);
  console.log(
    `[worker] ${result.checkedAt}: ${result.dueMonitorCount} monitor(s) due`
  );
}

await tick();
setInterval(() => {
  tick().catch((err: unknown) => {
    console.error("[worker] tick failed", err);
  });
}, config.pollIntervalMs);
