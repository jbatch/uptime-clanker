import type { CheckOutcome, Monitor } from "@uptime-clanker/shared";

export async function runHttpsCheck(monitor: Monitor): Promise<CheckOutcome> {
  const startedAt = performance.now();

  try {
    const response = await fetch(monitor.url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(monitor.timeoutSeconds * 1000)
    });
    const responseTimeMs = Math.round(performance.now() - startedAt);

    return {
      ok: response.status === 200,
      statusCode: response.status,
      responseTimeMs,
      error: response.status === 200 ? null : `HTTP ${response.status}`
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: null,
      responseTimeMs: Math.round(performance.now() - startedAt),
      error: err instanceof Error ? err.message : "Request failed"
    };
  }
}
