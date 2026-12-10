/**
 * V2 Lot C — resilience primitives for the live ingestion service.
 *
 * The replay source is local, but the service is written with the same
 * timeout/retry/breaker rules that a future subscription-backed live source
 * will need. Everything is injectable for deterministic tests.
 */

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type CircuitBreakerOptions = {
  failureThreshold?: number;
  cooldownMs?: number;
  now?: () => number;
};

export class LiveCircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failures = 0;
  private openedAt = 0;

  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 5;
    this.cooldownMs = options.cooldownMs ?? 60_000;
    this.now = options.now ?? (() => Date.now());
  }

  get currentState(): CircuitState {
    this.refresh();
    return this.state;
  }

  canAttempt(): boolean {
    this.refresh();
    if (this.state === "OPEN") return false;
    return true;
  }

  recordSuccess(): void {
    this.state = "CLOSED";
    this.failures = 0;
    this.openedAt = 0;
  }

  recordFailure(): void {
    if (this.state === "HALF_OPEN") {
      this.state = "OPEN";
      this.openedAt = this.now();
      return;
    }

    this.failures += 1;
    if (this.failures >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = this.now();
    }
  }

  private refresh(): void {
    if (this.state !== "OPEN") return;
    if (this.now() >= this.openedAt + this.cooldownMs) {
      this.state = "HALF_OPEN";
    }
  }
}

export type RetryOptions = {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Returns a factor in [0.5, 1]; inject `() => 1` in tests. */
  jitter?: () => number;
  sleep?: (ms: number) => Promise<void>;
  isRetryable?: (error: unknown) => boolean;
};

export type RetryResult<T> =
  | { ok: true; value: T; attempts: number }
  | { ok: false; error: unknown; attempts: number };

function sleepDefault(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<RetryResult<T>> {
  const attempts = options.attempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 1_000;
  const maxDelayMs = options.maxDelayMs ?? 10_000;
  const jitter = options.jitter ?? (() => 0.5 + Math.random() * 0.5);
  const sleep = options.sleep ?? sleepDefault;
  const isRetryable = options.isRetryable ?? (() => true);

  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return { ok: true, value: await fn(attempt), attempts: attempt };
    } catch (error) {
      lastError = error;
      if (attempt === attempts || !isRetryable(error)) {
        return { ok: false, error, attempts: attempt };
      }
      const delay = Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
      await sleep(Math.max(0, Math.round(delay * jitter())));
    }
  }

  return { ok: false, error: lastError, attempts };
}

/** Rejects if the wrapped promise takes longer than `ms`. */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message = "Live source timed out.",
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
