import type { MonitorCheck, MonitorStatus, UptimeMetric } from "./schemas.js";

export type CheckOutcome = {
  ok: boolean;
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
};

export type MonitorStateInput = {
  status: MonitorStatus;
  consecutiveSuccesses: number;
  consecutiveFailures: number;
  failureThreshold: number;
  recoveryThreshold: number;
};

export type MonitorStateResult = {
  status: MonitorStatus;
  consecutiveSuccesses: number;
  consecutiveFailures: number;
  openedIncident: boolean;
  resolvedIncident: boolean;
};

export function applyCheckOutcome(
  current: MonitorStateInput,
  outcome: CheckOutcome
): MonitorStateResult {
  if (current.status === "paused") {
    return {
      status: "paused",
      consecutiveSuccesses: current.consecutiveSuccesses,
      consecutiveFailures: current.consecutiveFailures,
      openedIncident: false,
      resolvedIncident: false
    };
  }

  const consecutiveSuccesses = outcome.ok
    ? current.consecutiveSuccesses + 1
    : 0;
  const consecutiveFailures = outcome.ok ? 0 : current.consecutiveFailures + 1;

  if (
    outcome.ok &&
    current.status === "down" &&
    consecutiveSuccesses >= current.recoveryThreshold
  ) {
    return {
      status: "up",
      consecutiveSuccesses,
      consecutiveFailures,
      openedIncident: false,
      resolvedIncident: true
    };
  }

  if (
    !outcome.ok &&
    current.status !== "down" &&
    consecutiveFailures >= current.failureThreshold
  ) {
    return {
      status: "down",
      consecutiveSuccesses,
      consecutiveFailures,
      openedIncident: true,
      resolvedIncident: false
    };
  }

  if (outcome.ok && current.status === "unknown") {
    return {
      status: "up",
      consecutiveSuccesses,
      consecutiveFailures,
      openedIncident: false,
      resolvedIncident: false
    };
  }

  return {
    status: current.status,
    consecutiveSuccesses,
    consecutiveFailures,
    openedIncident: false,
    resolvedIncident: false
  };
}

export function calculateUptimeMetric(input: {
  window: UptimeMetric["window"];
  checks: MonitorCheck[];
  now?: Date;
}): UptimeMetric {
  const now = input.now ?? new Date();
  const windowStart =
    input.window === "all"
      ? null
      : new Date(
          now.getTime() -
            {
              "24h": 24 * 60 * 60 * 1000,
              "7d": 7 * 24 * 60 * 60 * 1000,
              "30d": 30 * 24 * 60 * 60 * 1000
            }[input.window]
        );
  const checks = windowStart
    ? input.checks.filter((check) => new Date(check.checkedAt) >= windowStart)
    : input.checks;
  const successfulChecks = checks.filter((check) => check.ok).length;
  const responseTimes = checks
    .map((check) => check.responseTimeMs)
    .filter((value): value is number => value !== null);

  return {
    window: input.window,
    totalChecks: checks.length,
    successfulChecks,
    uptimePercentage:
      checks.length === 0 ? 0 : (successfulChecks / checks.length) * 100,
    averageResponseTimeMs:
      responseTimes.length === 0
        ? null
        : Math.round(
            responseTimes.reduce((total, value) => total + value, 0) /
              responseTimes.length
          )
  };
}
