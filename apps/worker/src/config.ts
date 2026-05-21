import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

loadEnv({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

export type WorkerConfig = {
  databasePath: string;
  pollIntervalMs: number;
};

export function readWorkerConfig(): WorkerConfig {
  return {
    databasePath:
      process.env.DATABASE_PATH ??
      fileURLToPath(
        new URL("../../api/.data/uptime-clanker.sqlite", import.meta.url)
      ),
    pollIntervalMs: Number.parseInt(
      process.env.WORKER_POLL_INTERVAL_MS ?? "30000",
      10
    )
  };
}
