import { readConfig } from "./config.js";
import { openDatabase } from "./db/connection.js";
import { migrate } from "./db/schema.js";
import { createApp } from "./http/app.js";
import { MonitorRepository } from "./repositories/monitors.js";
import { UserRepository } from "./repositories/users.js";
import { ensureBootstrapAdmin } from "./services/bootstrap.js";

const config = readConfig();
const db = openDatabase(config.databasePath);
migrate(db);

const users = new UserRepository(db);
const monitors = new MonitorRepository(db);

await ensureBootstrapAdmin({
  users,
  adminEmail: config.adminEmail,
  adminPassword: config.adminPassword
});

const app = await createApp({ config, users, monitors });

await app.listen({ host: config.host, port: config.port });
