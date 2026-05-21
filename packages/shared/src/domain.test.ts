import { describe, expect, it } from "vitest";

import { applyCheckOutcome } from "./domain.js";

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
