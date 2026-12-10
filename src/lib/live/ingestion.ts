import type { LiveSource, LiveSnapshot } from "./replay";
import {
  LiveCircuitBreaker,
  withRetry,
  withTimeout,
  type RetryOptions,
} from "./resilience";

/**
 * V2 Lot C — source polling with timeout, retries and a circuit breaker.
 * The replay source is local, but this is the single entry point a future
 * subscription-backed live source will use.
 */

export type LivePollResult =
  | { ok: true; snapshot: LiveSnapshot | null; attempts: number }
  | {
      ok: false;
      error: unknown;
      attempts: number;
      circuitOpen: boolean;
    };

export async function pollLiveSource(
  source: LiveSource,
  options: {
    breaker: LiveCircuitBreaker;
    timeoutMs?: number;
    retry?: RetryOptions;
  },
): Promise<LivePollResult> {
  if (!options.breaker.canAttempt()) {
    return {
      ok: false,
      error: new Error("Live circuit breaker is open."),
      attempts: 0,
      circuitOpen: true,
    };
  }

  const result = await withRetry(
    async () => withTimeout(source.poll(), options.timeoutMs ?? 5_000),
    options.retry,
  );

  if (result.ok) {
    options.breaker.recordSuccess();
    return {
      ok: true,
      snapshot: result.value,
      attempts: result.attempts,
    };
  }

  options.breaker.recordFailure();
  return {
    ok: false,
    error: result.error,
    attempts: result.attempts,
    circuitOpen: false,
  };
}
