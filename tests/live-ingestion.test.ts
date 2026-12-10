import { describe, expect, it } from "vitest";

import { pollLiveSource } from "@/lib/live/ingestion";
import type { LiveSource } from "@/lib/live/replay";
import { LiveCircuitBreaker } from "@/lib/live/resilience";

function source(poll: LiveSource["poll"]): LiveSource {
  return { poll, reset: () => {} };
}

describe("pollLiveSource", () => {
  it("retries a transient source failure and closes the breaker", async () => {
    let attempts = 0;
    const breaker = new LiveCircuitBreaker({ failureThreshold: 3 });
    const polled = await pollLiveSource(
      source(async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("transient");
        return { drivers: [], safetyCarDeployed: false };
      }),
      {
        breaker,
        retry: {
          attempts: 3,
          baseDelayMs: 1,
          jitter: () => 1,
          sleep: async () => {},
        },
      },
    );

    expect(polled).toMatchObject({ ok: true, attempts: 3 });
    expect(breaker.currentState).toBe("CLOSED");
  });

  it("opens the breaker after repeated failures and skips polling", async () => {
    let calls = 0;
    const breaker = new LiveCircuitBreaker({ failureThreshold: 2 });
    const liveSource = source(async () => {
      calls += 1;
      throw new Error("down");
    });

    const options = {
      breaker,
      retry: { attempts: 1, sleep: async () => {} },
    };

    expect(await pollLiveSource(liveSource, options)).toMatchObject({
      ok: false,
      attempts: 1,
    });
    expect(await pollLiveSource(liveSource, options)).toMatchObject({
      ok: false,
      attempts: 1,
    });
    expect(breaker.currentState).toBe("OPEN");

    const skipped = await pollLiveSource(liveSource, options);
    expect(skipped).toMatchObject({ ok: false, attempts: 0, circuitOpen: true });
    expect(calls).toBe(2);
  });

  it("times out a hung source", async () => {
    const breaker = new LiveCircuitBreaker({ failureThreshold: 3 });
    const polled = await pollLiveSource(
      source(() => new Promise(() => {})),
      {
        breaker,
        timeoutMs: 10,
        retry: { attempts: 1, sleep: async () => {} },
      },
    );

    expect(polled).toMatchObject({ ok: false, attempts: 1 });
    expect(breaker.currentState).toBe("CLOSED");
  });
});
