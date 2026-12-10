import { describe, expect, it } from "vitest";

import {
  LiveCircuitBreaker,
  withRetry,
  withTimeout,
} from "@/lib/live/resilience";

describe("LiveCircuitBreaker", () => {
  it("opens after the threshold, probes after cooldown, closes on success", () => {
    let clock = 0;
    const breaker = new LiveCircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 1_000,
      now: () => clock,
    });

    expect(breaker.canAttempt()).toBe(true);
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.currentState).toBe("CLOSED");
    breaker.recordFailure();
    expect(breaker.currentState).toBe("OPEN");
    expect(breaker.canAttempt()).toBe(false);

    clock += 1_000;
    expect(breaker.canAttempt()).toBe(true);
    expect(breaker.currentState).toBe("HALF_OPEN");

    breaker.recordFailure();
    expect(breaker.currentState).toBe("OPEN");

    clock += 1_000;
    expect(breaker.canAttempt()).toBe(true);
    breaker.recordSuccess();
    expect(breaker.currentState).toBe("CLOSED");
    expect(breaker.canAttempt()).toBe(true);
  });
});

describe("withRetry", () => {
  it("uses exponential backoff and stops on success", async () => {
    const sleeps: number[] = [];
    let attempts = 0;

    const result = await withRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("transient");
        return "ok";
      },
      {
        attempts: 3,
        baseDelayMs: 1_000,
        jitter: () => 1,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    expect(result).toEqual({ ok: true, value: "ok", attempts: 3 });
    expect(sleeps).toEqual([1_000, 2_000]);
  });

  it("does not retry a non-retryable error", async () => {
    const sleeps: number[] = [];
    const result = await withRetry(
      async () => {
        throw new Error("fatal");
      },
      {
        attempts: 3,
        isRetryable: () => false,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    expect(result).toMatchObject({ ok: false, attempts: 1 });
    expect(sleeps).toEqual([]);
  });

  it("returns the last error after exhausting the attempts", async () => {
    const result = await withRetry(
      async () => {
        throw new Error("still down");
      },
      {
        attempts: 2,
        jitter: () => 1,
        sleep: async () => {},
      },
    );

    expect(result).toMatchObject({ ok: false, attempts: 2 });
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(Error);
    }
  });
});

describe("withTimeout", () => {
  it("resolves a fast promise and rejects a slow one", async () => {
    await expect(withTimeout(Promise.resolve(42), 50)).resolves.toBe(42);

    await expect(
      withTimeout(
        new Promise((resolve) => setTimeout(() => resolve("late"), 50)),
        10,
      ),
    ).rejects.toThrow(/timed out/i);
  });
});
