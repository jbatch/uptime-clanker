import {
  migrate,
  DiagnosticsRepository,
  MonitorRepository,
  NotificationRepository,
  openDatabase,
  UserRepository
} from "@uptime-clanker/storage";
import { describe, expect, it } from "vitest";
import { readConfig } from "../config.js";
import { createApp } from "./app.js";
import { ensureBootstrapAdmin } from "../services/bootstrap.js";

async function testApp(configOverrides = {}) {
  const config = {
    ...readConfig(),
    databasePath: ":memory:",
    jwtSecret: "test-secret",
    adminEmail: "admin@example.com",
    adminPassword: "correct horse battery staple",
    ...configOverrides
  };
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

  return { app, monitors, notifications, diagnostics };
}

describe("api app", () => {
  it("allows both localhost and 127.0.0.1 Vite origins for CORS", async () => {
    const { app } = await testApp();

    for (const origin of ["http://localhost:5173", "http://127.0.0.1:5173"]) {
      const response = await app.inject({
        method: "OPTIONS",
        url: "/auth/login",
        headers: {
          origin,
          "access-control-request-method": "POST"
        }
      });

      expect(response.statusCode).toBe(204);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
    }
  });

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

  it("recovers the bootstrap admin when no active admin exists", async () => {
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

    await users.create({
      id: "00000000-0000-4000-8000-000000000021",
      email: "admin@example.com",
      name: "Locked Admin",
      passwordHash: "old-hash",
      role: "user",
      createdAt: "2026-05-21T00:00:00.000Z"
    });
    users.setDisabled("00000000-0000-4000-8000-000000000021", true);

    await ensureBootstrapAdmin({
      users,
      adminEmail: config.adminEmail,
      adminPassword: config.adminPassword
    });

    const app = await createApp({
      config,
      users,
      monitors: new MonitorRepository(db),
      notifications: new NotificationRepository(db),
      diagnostics: new DiagnosticsRepository(db)
    });
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().user).toMatchObject({
      email: "admin@example.com",
      role: "admin",
      disabled: false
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

  it("updates, soft deletes, and lists check history for a monitor", async () => {
    const { app, monitors } = await testApp();
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });
    const token = login.json().token as string;

    const createResponse = await app.inject({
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
    const createdMonitor = createResponse.json().monitor as { id: string };

    const updateResponse = await app.inject({
      method: "PATCH",
      url: `/monitors/${createdMonitor.id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Example Website",
        enabled: false
      }
    });

    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.json().monitor).toMatchObject({
      name: "Example Website",
      enabled: false,
      status: "paused"
    });

    const monitor = monitors.findById(createdMonitor.id);
    expect(monitor).not.toBeNull();

    monitors.recordCheckResult({
      monitor: monitor!,
      outcome: {
        ok: true,
        statusCode: 200,
        responseTimeMs: 33,
        error: null
      },
      checkedAt: "2026-05-21T00:00:00.000Z"
    });

    const checksResponse = await app.inject({
      method: "GET",
      url: `/monitors/${createdMonitor.id}/checks`,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(checksResponse.statusCode).toBe(200);
    expect(checksResponse.json().checks).toHaveLength(1);

    const deleteResponse = await app.inject({
      method: "DELETE",
      url: `/monitors/${createdMonitor.id}`,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(deleteResponse.statusCode).toBe(204);

    const listResponse = await app.inject({
      method: "GET",
      url: "/monitors",
      headers: { authorization: `Bearer ${token}` }
    });

    expect(listResponse.json().monitors).toEqual([]);
  });

  it("returns monitor detail with metrics and incidents", async () => {
    const { app, monitors } = await testApp();
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });
    const token = login.json().token as string;

    const createResponse = await app.inject({
      method: "POST",
      url: "/monitors",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: "Example",
        url: "https://example.com",
        intervalSeconds: 300,
        timeoutSeconds: 10,
        failureThreshold: 1,
        recoveryThreshold: 1
      }
    });
    const createdMonitor = createResponse.json().monitor as { id: string };
    const monitor = monitors.findById(createdMonitor.id);

    monitors.recordCheckResult({
      monitor: monitor!,
      outcome: {
        ok: false,
        statusCode: 500,
        responseTimeMs: 40,
        error: "HTTP 500"
      },
      checkedAt: "2026-05-21T00:00:00.000Z"
    });

    const response = await app.inject({
      method: "GET",
      url: `/monitors/${createdMonitor.id}`,
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      monitor: {
        id: createdMonitor.id,
        status: "down"
      },
      openIncident: {
        status: "open",
        failureReason: "HTTP 500"
      }
    });
    expect(response.json().metrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          window: "24h",
          totalChecks: 1,
          uptimePercentage: 0
        })
      ])
    );
  });

  it("saves notification settings and lists delivery logs", async () => {
    const { app, monitors, notifications } = await testApp();
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });
    const token = login.json().token as string;
    const userId = login.json().user.id as string;

    const updateResponse = await app.inject({
      method: "PUT",
      url: "/notification-settings",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        emailEnabled: true,
        slackEnabled: true,
        signalEnabled: false,
        emailAddress: "alerts@example.com",
        slackWebhookUrl: "https://hooks.slack.com/services/test",
        signalRecipient: null
      }
    });

    expect(updateResponse.statusCode).toBe(200);
    expect(updateResponse.json().settings).toMatchObject({
      emailEnabled: true,
      emailAddress: "alerts@example.com",
      slackEnabled: true
    });

    const monitor = monitors.create({
      id: "00000000-0000-4000-8000-000000000011",
      ownerUserId: userId,
      name: "Example",
      url: "https://example.com",
      intervalSeconds: 300,
      timeoutSeconds: 10,
      failureThreshold: 1,
      recoveryThreshold: 1
    });
    const result = monitors.recordCheckResult({
      monitor,
      outcome: {
        ok: false,
        statusCode: 500,
        responseTimeMs: 100,
        error: "HTTP 500"
      },
      checkedAt: "2026-05-21T00:00:00.000Z"
    });
    notifications.recordDelivery({
      userId,
      monitorId: monitor.id,
      incidentId: result.openedIncident!.id,
      channel: "email",
      eventType: "monitor_down",
      status: "failed",
      attemptedAt: "2026-05-21T00:01:00.000Z",
      errorMessage: "SMTP host and from address are required"
    });

    const deliveriesResponse = await app.inject({
      method: "GET",
      url: "/notification-deliveries",
      headers: { authorization: `Bearer ${token}` }
    });

    expect(deliveriesResponse.statusCode).toBe(200);
    expect(deliveriesResponse.json().deliveries).toEqual([
      expect.objectContaining({
        channel: "email",
        status: "failed",
        errorMessage: "SMTP host and from address are required"
      })
    ]);
  });

  it("sends test notifications into the delivery log", async () => {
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

    await app.inject({
      method: "PUT",
      url: "/notification-settings",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        emailEnabled: true,
        slackEnabled: false,
        signalEnabled: false,
        emailAddress: "alerts@example.com",
        slackWebhookUrl: null,
        signalRecipient: null
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/notification-settings/test",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        channel: "email"
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().delivery).toMatchObject({
      channel: "email",
      eventType: "test",
      status: "failed",
      monitorId: null,
      incidentId: null,
      errorMessage: "SMTP host and from address are required"
    });
  });

  it("records useful Signal connection failure details", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed", {
        cause: Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:8080"), {
          address: "127.0.0.1",
          code: "ECONNREFUSED",
          port: 8080,
          syscall: "connect"
        })
      });
    };

    try {
      const { app } = await testApp({
        signalEndpoint: "http://127.0.0.1:8080/v2/send",
        signalFromNumber: "+15551234567"
      });
      const login = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: {
          email: "admin@example.com",
          password: "correct horse battery staple"
        }
      });
      const token = login.json().token as string;

      await app.inject({
        method: "PUT",
        url: "/notification-settings",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          emailEnabled: false,
          slackEnabled: false,
          signalEnabled: true,
          emailAddress: null,
          slackWebhookUrl: null,
          signalRecipient: "+15557654321"
        }
      });

      const response = await app.inject({
        method: "POST",
        url: "/notification-settings/test",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          channel: "signal"
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().delivery).toMatchObject({
        channel: "signal",
        eventType: "test",
        status: "failed",
        errorMessage: "fetch failed: connect ECONNREFUSED 127.0.0.1:8080"
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns admin diagnostics", async () => {
    const { app, diagnostics } = await testApp();
    const login = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "admin@example.com",
        password: "correct horse battery staple"
      }
    });
    const token = login.json().token as string;
    diagnostics.recordWorkerHeartbeat({
      schedulerTickAt: new Date().toISOString(),
      workerTickAt: new Date().toISOString(),
      dueMonitorCount: 0,
      checkedMonitorCount: 0
    });

    const response = await app.inject({
      method: "GET",
      url: "/admin/diagnostics",
      headers: { authorization: `Bearer ${token}` }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().diagnostics).toMatchObject({
      appVersion: "0.1.0",
      databaseReachable: true,
      schedulerStatus: "ok",
      workerStatus: "ok",
      failedNotificationsLast24h: 0
    });
  });

  it("lets an admin create and disable a trusted user", async () => {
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

    const createResponse = await app.inject({
      method: "POST",
      url: "/admin/users",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        email: "trusted@example.com",
        name: "Trusted User",
        password: "another correct horse",
        role: "user"
      }
    });

    expect(createResponse.statusCode).toBe(200);
    const user = createResponse.json().user as { id: string };

    const disableResponse = await app.inject({
      method: "PATCH",
      url: `/admin/users/${user.id}/disabled`,
      headers: { authorization: `Bearer ${token}` },
      payload: { disabled: true }
    });

    expect(disableResponse.statusCode).toBe(200);
    expect(disableResponse.json().user).toMatchObject({
      email: "trusted@example.com",
      disabled: true
    });

    const userLogin = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: "trusted@example.com",
        password: "another correct horse"
      }
    });

    expect(userLogin.statusCode).toBe(401);
  });
});
