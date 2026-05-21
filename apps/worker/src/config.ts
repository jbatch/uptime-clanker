import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

loadEnv({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

export type WorkerConfig = {
  databasePath: string;
  pollIntervalMs: number;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string | null;
  smtpPassword: string | null;
  smtpFrom: string | null;
  signalEndpoint: string | null;
  signalToken: string | null;
  signalFromNumber: string | null;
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
    ),
    smtpHost: process.env.SMTP_HOST ?? null,
    smtpPort: Number.parseInt(process.env.SMTP_PORT ?? "587", 10),
    smtpSecure: process.env.SMTP_SECURE === "true",
    smtpUsername: process.env.SMTP_USERNAME ?? null,
    smtpPassword: process.env.SMTP_PASSWORD ?? null,
    smtpFrom: process.env.SMTP_FROM ?? null,
    signalEndpoint: process.env.SIGNAL_ENDPOINT ?? null,
    signalToken: process.env.SIGNAL_TOKEN ?? null,
    signalFromNumber: process.env.SIGNAL_FROM_NUMBER ?? null
  };
}
