import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

loadEnv({ path: fileURLToPath(new URL("../../../.env", import.meta.url)) });

export type ApiConfig = {
  appVersion: string;
  host: string;
  port: number;
  databasePath: string;
  jwtSecret: string;
  adminEmail: string | null;
  adminPassword: string | null;
  webOrigins: string[];
};

function readWebOrigins(): string[] {
  const configuredOrigins = process.env.WEB_ORIGIN ?? process.env.WEB_ORIGINS;

  if (configuredOrigins) {
    return configuredOrigins
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  return ["http://localhost:5173", "http://127.0.0.1:5173"];
}

export function readConfig(): ApiConfig {
  return {
    appVersion: process.env.APP_VERSION ?? "0.1.0",
    host: process.env.API_HOST ?? "127.0.0.1",
    port: Number.parseInt(process.env.API_PORT ?? "4000", 10),
    databasePath:
      process.env.DATABASE_PATH ??
      fileURLToPath(new URL("../.data/uptime-clanker.sqlite", import.meta.url)),
    jwtSecret: process.env.JWT_SECRET ?? "dev-only-change-me",
    adminEmail: process.env.ADMIN_EMAIL ?? null,
    adminPassword: process.env.ADMIN_PASSWORD ?? null,
    webOrigins: readWebOrigins()
  };
}
