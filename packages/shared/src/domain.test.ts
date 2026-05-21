import { describe, expect, it } from "vitest";

import { applyCheckOutcome, calculateUptimeMetric } from "./domain.js";

describe("applyCheckOutcome", () => {
  it("marks an unknown monitor up after a successful check", () => {
    expect(
      applyCheckOutcome(
        {
          status: "unknown",
          consecutiveSuccesses: 0,
          consecutiveFailures: 0,
          failureThreshold: 2,
          recoveryThreshold: 2
        },
        { ok: true, statusCode: 200, responseTimeMs: 42, error: null }
      )
    ).toMatchObject({
      status: "up",
      consecutiveSuccesses: 1,
      consecutiveFailures: 0,
      openedIncident: false,
      resolvedIncident: false
    });
  });

  it("opens an incident once failures reach the threshold", () => {
    expect(
      applyCheckOutcome(
        {
          status: "up",
          consecutiveSuccesses: 12,
          consecutiveFailures: 1,
          failureThreshold: 2,
          recoveryThreshold: 2
        },
        { ok: false, statusCode: 500, responseTimeMs: 120, error: "HTTP 500" }
      )
    ).toMatchObject({
      status: "down",
      consecutiveSuccesses: 0,
      consecutiveFailures: 2,
      openedIncident: true,
      resolvedIncident: false
    });
  });

  it("resolves an incident once successes reach the threshold", () => {
    expect(
      applyCheckOutcome(
        {
          status: "down",
          consecutiveSuccesses: 1,
          consecutiveFailures: 0,
          failureThreshold: 2,
          recoveryThreshold: 2
        },
        { ok: true, statusCode: 200, responseTimeMs: 80, error: null }
      )
    ).toMatchObject({
      status: "up",
      consecutiveSuccesses: 2,
      consecutiveFailures: 0,
      openedIncident: false,
      resolvedIncident: true
    });
  });
});

describe("calculateUptimeMetric", () => {
  it("calculates uptime and average response time for a time window", () => {
    const metric = calculateUptimeMetric({
      window: "24h",
      now: new Date("2026-05-21T12:00:00.000Z"),
      checks: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          monitorId: "00000000-0000-4000-8000-000000000010",
          checkedAt: "2026-05-21T11:00:00.000Z",
          ok: true,
          statusCode: 200,
          responseTimeMs: 100,
          error: null
        },
        {
          id: "00000000-0000-4000-8000-000000000002",
          monitorId: "00000000-0000-4000-8000-000000000010",
          checkedAt: "2026-05-21T10:00:00.000Z",
          ok: false,
          statusCode: 500,
          responseTimeMs: 300,
          error: "HTTP 500"
        },
        {
          id: "00000000-0000-4000-8000-000000000003",
          monitorId: "00000000-0000-4000-8000-000000000010",
          checkedAt: "2026-05-19T11:00:00.000Z",
          ok: true,
          statusCode: 200,
          responseTimeMs: 50,
          error: null
        }
      ]
    });

    expect(metric).toEqual({
      window: "24h",
      totalChecks: 2,
      successfulChecks: 1,
      uptimePercentage: 50,
      averageResponseTimeMs: 200
    });
  });
});
