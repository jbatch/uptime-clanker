import { describe, expect, it } from "vitest";
import { readConfig } from "../config.js";
import { openDatabase } from "../db/connection.js";
import { migrate } from "../db/schema.js";
import { createApp } from "./app.js";
import { MonitorRepository } from "../repositories/monitors.js";
import { UserRepository } from "../repositories/users.js";
import { ensureBootstrapAdmin } from "../services/bootstrap.js";

async function testApp() {
  const config = {
    ...readConfig(),
    databasePath: ":memory:",
    jwtSecret: "test-secret",
    adminEmail: "admin@example.com",
    adminPassword: "correct horse battery staple"
  };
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

  return { app };
}

describe("api app", () => {
  it("logs in the bootstrap admin and returns a JWT", async () => {
    const { app } = await testApp();
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.token).toEqual(expect.any(String));
    expect(body.user).toMatchObject({
      email: "admin@example.com",
      role: "admin"
    });
  });

  it("creates a monitor using the shared Zod contract", async () => {
    const { app } = await testApp();
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });
    const token = login.json().token as string;

    const response = await app.inject({
      method: "POST",
      url: "/monitors",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Example",
        url: "https://example.com",
        intervalSeconds: 300,
        timeoutSeconds: 10,
        failureThreshold: 2,
        recoveryThreshold: 2
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().monitor).toMatchObject({
      name: "Example",
      url: "https://example.com",
      status: "unknown"
    });
  });
});
