import { describe, expect, it } from "vitest";

import { performWorkerTick } from "./tick.js";
import {
  migrate,
  MonitorRepository,
  openDatabase,
  UserRepository
} from "@uptime-clanker/storage";
import { randomUUID } from "node:crypto";

describe("performWorkerTick", () => {
  it("records checks for due monitors", async () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const users = new UserRepository(db);
    const monitors = new MonitorRepository(db);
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
      intervalSeconds: 300,
      timeoutSeconds: 10,
      failureThreshold: 2,
      recoveryThreshold: 2
    });

    const result = await performWorkerTick(
      monitors,
      async () => ({
        ok: true,
        statusCode: 200,
        responseTimeMs: 25,
        error: null
      }),
      new Date("2026-05-21T00:00:00.000Z")
    );

    expect(result).toEqual({
      checkedAt: "2026-05-21T00:00:00.000Z",
      dueMonitorCount: 1,
      checkedMonitorCount: 1
    });
    expect(monitors.findById(monitor.id)).toMatchObject({
      status: "up",
      lastStatusCode: 200,
      lastResponseTimeMs: 25
    });
    expect(monitors.listRecentChecks(monitor.id)).toHaveLength(1);
  });
});
