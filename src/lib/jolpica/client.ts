import { z } from "zod";

const BASE_URL =
  process.env.JOLPICA_BASE_URL ?? "https://api.jolpi.ca/ergast/f1";
const USER_AGENT = process.env.JOLPICA_USER_AGENT ?? "ApexGrid/0.1";

const CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_REQUEST_INTERVAL_MS = 1_000;
const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_BACKOFF_MS = 10_000;

type CacheEntry = { expiresAt: number; value: unknown };

const cache = new Map<string, CacheEntry>();

export class JolpicaError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryable = false,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "JolpicaError";
  }
}

function retryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_BACKOFF_MS);
  }
  const date = Date.parse(value);
  if (!Number.isNaN(date)) {
    return Math.min(Math.max(date - Date.now(), 0), MAX_BACKOFF_MS);
  }
  return undefined;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Starts are spaced without ever exceeding the requested interval, even when
 * callers launch several requests at once: the slot is reserved synchronously
 * before awaiting so parallel calls cannot fire in the same burst.
 */
let nextRequestSlotAt = 0;

async function throttle(minIntervalMs: number): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextRequestSlotAt);
  nextRequestSlotAt = slot + minIntervalMs;
  const wait = slot - now;
  if (wait > 0) await sleep(wait);
}

/**
 * Jolpica/Ergast caps list endpoints at 30 rows by default and a season's
 * drivers table can exceed it (FP/test drivers included). Ask for 100 rows
 * unless the caller already set a limit.
 */
function withDefaultLimit(path: string): string {
  const [pathname, query = ""] = path.split("?", 2);
  if (/(?:^|&)limit=/.test(query)) return path;
  return query
    ? `${pathname}?${query}&limit=100`
    : `${pathname}?limit=100`;
}

/**
 * Server-only Jolpica client: 10-minute cache (CDN-aligned), polite pacing,
 * timeout and bounded exponential backoff. Never called from the browser.
 */
export async function fetchJolpica<T>(
  path: string,
  schema: z.ZodType<T>,
  options: { force?: boolean; minIntervalMs?: number } = {},
): Promise<T> {
  const url = `${BASE_URL.replace(/\/$/, "")}/${withDefaultLimit(
    path.replace(/^\//, ""),
  )}`;

  if (!options.force) {
    const cached = cache.get(url);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
  }

  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    await throttle(options.minIntervalMs ?? MIN_REQUEST_INTERVAL_MS);
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      REQUEST_TIMEOUT_MS,
    );

    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": USER_AGENT,
          accept: "application/json",
        },
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        throw new JolpicaError(
          `Jolpica responded with HTTP ${response.status}.`,
          response.status,
          retryable,
          retryAfterMs(response.headers.get("retry-after")),
        );
      }

      const json: unknown = await response.json();
      const parsed = schema.safeParse(json);
      if (!parsed.success) {
        throw new JolpicaError(
          `Unexpected Jolpica payload on ${path}.`,
        );
      }

      cache.set(url, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        value: parsed.data,
      });
      return parsed.data;
    } catch (error) {
      lastError = error;
      const retryable =
        error instanceof JolpicaError ? error.retryable : true;
      if (!retryable || attempt === MAX_ATTEMPTS) break;
      const backoff =
        error instanceof JolpicaError && error.retryAfterMs !== undefined
          ? error.retryAfterMs
          : 1_000 * 2 ** (attempt - 1);
      await sleep(Math.min(backoff, MAX_BACKOFF_MS));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new JolpicaError("Unknown Jolpica error.");
}

export function clearJolpicaCache(): void {
  cache.clear();
}
