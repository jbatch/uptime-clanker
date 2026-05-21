import "dotenv/config";

export type WorkerConfig = {
  pollIntervalMs: number;
};

export function readWorkerConfig(): WorkerConfig {
  return {
    pollIntervalMs: Number.parseInt(
      process.env.WORKER_POLL_INTERVAL_MS ?? "30000",
      10
    )
  };
}
