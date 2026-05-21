import {
  migrate,
  MonitorRepository,
  NotificationRepository,
  openDatabase,
  UserRepository
} from "@uptime-clanker/storage";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createNotificationDispatcher } from "./notifications.js";
import type { WorkerConfig } from "./config.js";

const testConfig: WorkerConfig = {
  databasePath: ":memory:",
  pollIntervalMs: 30000,
  smtpHost: null,
  smtpPort: 587,
  smtpSecure: false,
  smtpUsername: null,
  smtpPassword: null,
  smtpFrom: null,
  signalEndpoint: "https://signal.example.test/send",
  signalToken: null,
  signalFromNumber: null
};

describe("createNotificationDispatcher", () => {
  it("records delivery attempts for enabled and disabled channels", async () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const users = new UserRepository(db);
    const monitors = new MonitorRepository(db);
    const notifications = new NotificationRepository(db);
    const user = users.create({
      id: randomUUID(),
      email: "owner@example.com",
      name: "Owner",
      passwordHash: "test",
      role: "user",
      createdAt: "2026-05-21T00:00:00.000Z"
    });
    const monitor = monitors.create({
      id: randomUUID(),
      ownerUserId: user.id,
      name: "Example",
      url: "https://example.com",
      intervalSeconds: 60,
      timeoutSeconds: 10,
      failureThreshold: 1,
      recoveryThreshold: 1
    });
    notifications.updateSettings(user.id, {
      emailEnabled: false,
      slackEnabled: true,
      signalEnabled: false,
      emailAddress: null,
      slackWebhookUrl: "https://hooks.slack.com/services/test",
      signalRecipient: null
    });
    const checkResult = monitors.recordCheckResult({
      monitor,
      outcome: {
        ok: false,
        statusCode: 500,
        responseTimeMs: 12,
        error: "HTTP 500"
      },
      checkedAt: "2026-05-21T00:00:00.000Z"
    });
    const sentMessages: string[] = [];
    const dispatch = createNotificationDispatcher({
      notifications,
      config: testConfig,
      adapters: {
        slack: async (message) => {
          sentMessages.push(message.text);
        }
      }
    });

    await dispatch({
      monitor: checkResult.monitor,
      incident: checkResult.openedIncident!,
      eventType: "monitor_down"
    });

    expect(sentMessages).toHaveLength(1);
    expect(
      notifications.listDeliveriesForUser({
        userId: user.id,
        isAdmin: false
      })
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          channel: "slack",
          status: "delivered"
        }),
        expect.objectContaining({
          channel: "email",
          status: "skipped",
          errorMessage: "Channel disabled"
        })
      ])
    );
  });
});
