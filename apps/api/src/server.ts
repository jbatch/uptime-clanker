import {
  migrate,
  DiagnosticsRepository,
  MonitorRepository,
  NotificationRepository,
  openDatabase,
  UserRepository
} from "@uptime-clanker/storage";
import { readConfig } from "./config.js";
import { createApp } from "./http/app.js";
import { ensureBootstrapAdmin } from "./services/bootstrap.js";

const config = readConfig();
const db = openDatabase(config.databasePath);
migrate(db);

const users = new UserRepository(db);
const monitors = new MonitorRepository(db);
const notifications = new NotificationRepository(db);
const diagnostics = new DiagnosticsRepository(db);

await ensureBootstrapAdmin({
  users,
  adminEmail: config.adminEmail,
  adminPassword: config.adminPassword
});

const app = await createApp({
  config,
  users,
  monitors,
  notifications,
  diagnostics
});

await app.listen({ host: config.host, port: config.port });
