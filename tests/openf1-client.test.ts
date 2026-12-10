import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  OpenF1Error,
  createOpenF1Client,
  type OpenF1Fetch,
  type OpenF1FetchResponse,
} from "@/lib/openf1/client";

const schema = z.object({ ok: z.boolean() });

function response(
  body: unknown,
  init: { status?: number; retryAfter?: string } = {},
): OpenF1FetchResponse {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name) =>
        name.toLowerCase() === "retry-after"
          ? (init.retryAfter ?? null)
          : null,
    },
    json: async () => body,
  };
}

function clientWith(
  fetchImpl: OpenF1Fetch,
  overrides: Parameters<typeof createOpenF1Client>[0] = {},
) {
  const sleeps: number[] = [];
  const client = createOpenF1Client({
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => 10_000,
    minRequestIntervalMs: 0,
    jitter: () => 1,
    ...overrides,
  });
  return { client, sleeps };
}

describe("OpenF1 historical client", () => {
  it("calls the historical endpoint with a generic User-Agent", async () => {
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => response({ ok: true }));
    const { client } = clientWith(fetchImpl);

    await expect(
      client.fetchJson("/race_control?session_key=1", schema),
    ).resolves.toEqual({ ok: true });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://api.openf1.org/v1/race_control?session_key=1");
    expect(init.headers["user-agent"]).toBe("ApexGrid/0.1");
    expect(init.cache).toBe("no-store");
  });

  it("retries a 5xx with exponential backoff", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => {
      attempt += 1;
      return attempt < 3 ? response({}, { status: 503 }) : response({ ok: true });
    });
    const { client, sleeps } = clientWith(fetchImpl, { maxAttempts: 4 });

    await expect(client.fetchJson("/sessions", schema)).resolves.toEqual({
      ok: true,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([1_000, 2_000]);
  });

  it("honours Retry-After on a 429", async () => {
    let attempt = 0;
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => {
      attempt += 1;
      return attempt === 1
        ? response({}, { status: 429, retryAfter: "2" })
        : response({ ok: true });
    });
    const { client, sleeps } = clientWith(fetchImpl);

    await client.fetchJson("/sessions", schema);
    expect(sleeps).toEqual([2_000]);
  });

  it("does not retry a 404", async () => {
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => response({}, { status: 404 }));
    const { client, sleeps } = clientWith(fetchImpl);

    await expect(client.fetchJson("/sessions", schema)).rejects.toBeInstanceOf(
      OpenF1Error,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });

  it("does not retry an unexpected payload", async () => {
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => response({ nope: true }));
    const { client, sleeps } = clientWith(fetchImpl);

    await expect(client.fetchJson("/sessions", schema)).rejects.toThrow(
      /Unexpected OpenF1 payload/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleeps).toEqual([]);
  });

  it("stops after the maximum number of attempts", async () => {
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => response({}, { status: 500 }));
    const { client, sleeps } = clientWith(fetchImpl, { maxAttempts: 3 });

    await expect(client.fetchJson("/sessions", schema)).rejects.toBeInstanceOf(
      OpenF1Error,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([1_000, 2_000]);
  });

  it("paces consecutive requests for the free tier", async () => {
    let clock = 10_000;
    const sleeps: number[] = [];
    const fetchImpl = vi.fn<OpenF1Fetch>(async () => response({ ok: true }));
    const client = createOpenF1Client({
      fetchImpl,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      minRequestIntervalMs: 2_000,
      jitter: () => 1,
    });

    await client.fetchJson("/sessions", schema);
    expect(sleeps).toEqual([]);
    await client.fetchJson("/race_control", schema);
    expect(sleeps).toEqual([2_000]);
  });
});
