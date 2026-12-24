import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readF1Feed } from "@/lib/live/f1/connection";
import type { F1Topics } from "@/lib/live/f1/state";

const RS = "\x1e";

class FakeSocket extends EventTarget {
  static last: FakeSocket;
  sent: Record<string, unknown>[] = [];
  closed = false;

  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data.replace(RS, "")));
  }
  close() {
    this.closed = true;
  }
  receive(data: string) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const session = (Key: number) => ({
  Key,
  Type: "Race",
  Name: "Race",
  StartDate: "2026-12-06T17:00:00",
  GmtOffset: "04:00:00",
});

const initial = JSON.stringify({
  type: 3,
  invocationId: "1",
  result: { SessionInfo: session(1), LapCount: { CurrentLap: 1, TotalLaps: 58 } },
});
const update = (topic: string, patch: unknown) =>
  JSON.stringify({ type: 1, target: "feed", arguments: [topic, patch, "t"] });

function start(silenceTimeoutMs?: number) {
  const abort = new AbortController();
  const received: F1Topics[] = [];
  const done = readF1Feed({
    signal: abort.signal,
    silenceTimeoutMs,
    onTopics: (topics) => received.push(structuredClone(topics)),
  });
  // Avoids an unhandled rejection before the assertion is attached.
  done.catch(() => undefined);
  const socket = FakeSocket.last;
  socket.dispatchEvent(new Event("open"));
  return { abort, received, done, socket };
}

describe("readF1Feed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("subscribes, merges the updates and stops on abort", async () => {
    const { abort, received, done, socket } = start();
    expect(socket.sent[0]).toEqual({ protocol: "json", version: 1 });
    expect(socket.sent[1]).toMatchObject({ target: "Subscribe" });

    socket.receive(`{}${RS}${initial}${RS}`);
    // One record split over two frames.
    const record = update("LapCount", { CurrentLap: 2 }) + RS;
    socket.receive(record.slice(0, 20));
    socket.receive(record.slice(20));

    expect(received.map((topics) => topics.LapCount)).toEqual([
      { CurrentLap: 1, TotalLaps: 58 },
      { CurrentLap: 2, TotalLaps: 58 },
    ]);

    abort.abort();
    await expect(done).resolves.toBeUndefined();
    expect(socket.closed).toBe(true);
  });

  it("fails when the server refuses the subscription", async () => {
    const { done, socket } = start();
    socket.receive(
      JSON.stringify({ type: 3, invocationId: "1", error: "Unauthorized" }) + RS,
    );
    await expect(done).rejects.toThrow("Unauthorized");
  });

  it("reconnects from scratch when another session starts", async () => {
    const { done, socket, received } = start();
    socket.receive(initial + RS + update("SessionInfo", session(2)) + RS);
    await expect(done).rejects.toThrow("another session");
    expect(received).toEqual([]);
  });

  it("fails on a malformed record, a close and a silent feed", async () => {
    const malformed = start();
    malformed.socket.receive(`not json${RS}`);
    await expect(malformed.done).rejects.toThrow();

    const closed = start();
    closed.socket.dispatchEvent(new Event("close"));
    await expect(closed.done).rejects.toThrow("closed");

    const silent = start(1_000);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(silent.done).rejects.toThrow("silent");
  });
});
