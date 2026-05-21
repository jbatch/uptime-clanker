import type { MonitorStatus } from "./schemas.js";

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
