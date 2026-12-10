import { z } from "zod";

/**
 * V2 Lot A — server-only OpenF1 client, **historical data only**.
 *
 * Historical data (2023+) is free and needs no authentication, with a
 * documented limit of 3 req/s and 30 req/min. The live tier is a paid
 * subscription and is deliberately out of scope here (see Lot C / C0).
 *
 * The client is dependency-injected so retries, backoff and throttling can be
 * tested without network access.
 */

const DEFAULT_BASE_URL = "https://api.openf1.org/v1";
const DEFAULT_USER_AGENT = "ApexGrid/0.1";

const DEFAULT_MAX_ATTEMPTS = 4;
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
/** 30 req/min ⇒ 2.2 s between calls keeps a safety margin. */
const DEFAULT_MIN_REQUEST_INTERVAL_MS = 2_200;
const DEFAULT_BACKOFF_BASE_MS = 1_000;
const DEFAULT_MAX_BACKOFF_MS = 10_000;

export type OpenF1FetchResponse = {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
};

export type OpenF1Fetch = (
  url: string,
  init: {
    headers: Record<string, string>;
    signal: AbortSignal;
    cache: "no-store";
  },
) => Promise<OpenF1FetchResponse>;

export type OpenF1ClientOptions = {
  baseUrl?: string;
  userAgent?: string;
  fetchImpl?: OpenF1Fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  maxAttempts?: number;
  requestTimeoutMs?: number;
  minRequestIntervalMs?: number;
  backoffBaseMs?: number;
  maxBackoffMs?: number;
  /** Returns a factor in [0.5, 1]; tests inject `() => 1` for determinism. */
  jitter?: () => number;
};

export class OpenF1Error extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryable = false,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "OpenF1Error";
  }
}

export type OpenF1Client = {
  fetchJson<T>(path: string, schema: z.ZodType<T>): Promise<T>;
};

function sleepDefault(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryAfterMs(
  value: string | null,
  maxBackoffMs: number,
): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, maxBackoffMs);
  }
  const date = Date.parse(value);
  if (!Number.isNaN(date)) {
    return Math.min(Math.max(date - Date.now(), 0), maxBackoffMs);
  }
  return undefined;
}

export function createOpenF1Client(
  options: OpenF1ClientOptions = {},
): OpenF1Client {
  const baseUrl = options.baseUrl ?? process.env.OPENF1_BASE_URL ?? DEFAULT_BASE_URL;
  const userAgent =
    options.userAgent ?? process.env.OPENF1_USER_AGENT ?? DEFAULT_USER_AGENT;
  const fetchImpl =
    options.fetchImpl ?? (globalThis.fetch as unknown as OpenF1Fetch);
  const sleep = options.sleep ?? sleepDefault;
  const now = options.now ?? (() => Date.now());
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const requestTimeoutMs =
    options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const minRequestIntervalMs =
    options.minRequestIntervalMs ?? DEFAULT_MIN_REQUEST_INTERVAL_MS;
  const backoffBaseMs = options.backoffBaseMs ?? DEFAULT_BACKOFF_BASE_MS;
  const maxBackoffMs = options.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS;
  const jitter = options.jitter ?? (() => 0.5 + Math.random() * 0.5);

  let lastRequestAt = 0;

  async function throttle(): Promise<void> {
    const wait = lastRequestAt + minRequestIntervalMs - now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = now();
  }

  function backoff(attempt: number): number {
    const exponential = Math.min(
      backoffBaseMs * 2 ** (attempt - 1),
      maxBackoffMs,
    );
    return Math.max(0, Math.round(exponential * jitter()));
  }

  return {
    async fetchJson<T>(path: string, schema: z.ZodType<T>): Promise<T> {
      const url = `${baseUrl.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;
      let lastError: unknown;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        await throttle();

        const controller = new AbortController();
        const timeout = setTimeout(
          () => controller.abort(),
          requestTimeoutMs,
        );

        try {
          const response = await fetchImpl(url, {
            headers: {
              "user-agent": userAgent,
              accept: "application/json",
            },
            signal: controller.signal,
            cache: "no-store",
          });

          if (!response.ok) {
            const retryable = response.status === 429 || response.status >= 500;
            throw new OpenF1Error(
              `OpenF1 responded with HTTP ${response.status}.`,
              response.status,
              retryable,
              retryAfterMs(
                response.headers.get("retry-after"),
                maxBackoffMs,
              ),
            );
          }

          const json: unknown = await response.json();
          const parsed = schema.safeParse(json);
          if (!parsed.success) {
            throw new OpenF1Error(`Unexpected OpenF1 payload on ${path}.`);
          }

          return parsed.data;
        } catch (error) {
          lastError = error;
          const retryable =
            error instanceof OpenF1Error ? error.retryable : true;
          if (!retryable || attempt === maxAttempts) break;

          const delay =
            error instanceof OpenF1Error &&
            error.retryAfterMs !== undefined
              ? error.retryAfterMs
              : backoff(attempt);
          await sleep(Math.min(delay, maxBackoffMs));
        } finally {
          clearTimeout(timeout);
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new OpenF1Error("Unknown OpenF1 error.");
    },
  };
}

let defaultClient: OpenF1Client | undefined;

/** Shared client for the worker and server actions. */
export function getOpenF1Client(): OpenF1Client {
  defaultClient ??= createOpenF1Client();
  return defaultClient;
}

export function fetchOpenF1<T>(
  path: string,
  schema: z.ZodType<T>,
): Promise<T> {
  return getOpenF1Client().fetchJson(path, schema);
}
