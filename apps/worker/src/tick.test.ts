import { describe, expect, it } from "vitest";

import { performWorkerTick } from "./tick.js";

describe("performWorkerTick", () => {
  it("returns a deterministic worker tick summary", async () => {
    const result = await performWorkerTick(
      { countDueMonitors: async () => 3 },
      new Date("2026-05-21T00:00:00.000Z")
    );

    expect(result).toEqual({
      checkedAt: "2026-05-21T00:00:00.000Z",
      dueMonitorCount: 3
    });
  });
});
