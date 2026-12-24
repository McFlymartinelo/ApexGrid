import {
  F1_TOPICS,
  mergeF1Update,
  readF1SessionInfo,
  type F1Topics,
} from "./state";

/**
 * Official F1 live timing — one anonymous SignalR Core connection (JSON
 * protocol over WebSocket). No account, no token, read-only.
 */

export const F1_LIVE_URL = "wss://livetiming.formula1.com/signalrcore";

const RECORD_SEPARATOR = "\x1e";
const PING_INTERVAL_MS = 15_000;
/** The server pings every 15 s: a longer silence means a dead connection. */
const SILENCE_TIMEOUT_MS = 45_000;

type SignalRMessage = {
  type?: number;
  target?: string;
  arguments?: unknown[];
  result?: unknown;
  error?: string;
};

/**
 * Resolves when the connection ends normally, rejects on a failure.
 * `onTopics` receives the merged state after each batch of messages.
 */
export function readF1Feed(options: {
  signal: AbortSignal;
  onTopics: (topics: F1Topics) => void;
  url?: string;
  silenceTimeoutMs?: number;
}): Promise<void> {
  const silenceTimeoutMs = options.silenceTimeoutMs ?? SILENCE_TIMEOUT_MS;

  return new Promise<void>((resolve, reject) => {
    if (options.signal.aborted) {
      resolve();
      return;
    }

    const socket = new WebSocket(options.url ?? F1_LIVE_URL);
    let topics: F1Topics | null = null;
    let buffer = "";
    let settled = false;
    let lastMessageAt = Date.now();

    const send = (message: unknown) =>
      socket.send(JSON.stringify(message) + RECORD_SEPARATOR);

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearInterval(timer);
      options.signal.removeEventListener("abort", onAbort);
      socket.close();
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish();
    options.signal.addEventListener("abort", onAbort);

    const timer = setInterval(() => {
      if (Date.now() - lastMessageAt > silenceTimeoutMs) {
        finish(new Error("F1 live feed is silent."));
      } else if (topics) {
        send({ type: 6 });
      }
    }, Math.min(PING_INTERVAL_MS, silenceTimeoutMs));

    /** Returns true when the state changed. */
    const handle = (message: SignalRMessage): boolean => {
      if (message.error) {
        throw new Error(`F1 live feed refused: ${message.error}`);
      }
      if (message.type === 7) {
        throw new Error("F1 live feed closed by the server.");
      }
      if (message.type === 3) {
        if (typeof message.result !== "object" || message.result === null) {
          throw new Error("F1 live feed sent no initial state.");
        }
        topics = { ...message.result };
        return true;
      }
      if (message.type === 1 && message.target === "feed" && topics) {
        const [topic, patch] = message.arguments ?? [];
        if (typeof topic !== "string") return false;
        const previousKey = readF1SessionInfo(topics)?.key;
        topics[topic] = mergeF1Update(topics[topic], patch);
        if (
          previousKey !== undefined &&
          readF1SessionInfo(topics)?.key !== previousKey
        ) {
          // The other topics still describe the previous session: reconnect
          // to get a clean initial state.
          throw new Error("F1 live feed switched to another session.");
        }
        return true;
      }
      return false;
    };

    socket.addEventListener("open", () => {
      send({ protocol: "json", version: 1 });
      send({
        type: 1,
        invocationId: "1",
        target: "Subscribe",
        arguments: [F1_TOPICS],
      });
    });

    socket.addEventListener("message", (event) => {
      if (settled) return;
      lastMessageAt = Date.now();
      buffer += String(event.data);
      const records = buffer.split(RECORD_SEPARATOR);
      buffer = records.pop() ?? "";
      try {
        let changed = false;
        for (const record of records) {
          if (record && handle(JSON.parse(record) as SignalRMessage)) {
            changed = true;
          }
        }
        if (changed && topics) options.onTopics(topics);
      } catch (error) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    });

    socket.addEventListener("error", () => {
      finish(new Error("F1 live feed connection failed."));
    });
    socket.addEventListener("close", (event) => {
      finish(new Error(`F1 live feed closed (${event.code}).`));
    });
  });
}
