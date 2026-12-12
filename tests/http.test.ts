import { describe, expect, it } from "vitest";

import {
  emailRateLimitKey,
  getRetryAfterSeconds,
  getWindowStart,
} from "@/lib/auth/rate-limit";
import { invalidInput, noStoreJson } from "@/lib/http/api";
import { getClientIp, trustedProxyHeaders } from "@/lib/http/client-ip";
import {
  isAllowedOrigin,
  isRequestOriginAllowed,
  normalizeOrigin,
} from "@/lib/http/origin";

describe("origin checks (§7 CSRF)", () => {
  it("normalizes origins and strips paths", () => {
    expect(normalizeOrigin("http://LOCALHOST:3000")).toBe(
      "http://localhost:3000",
    );
    expect(normalizeOrigin("https://apexgrid.example/some/path")).toBe(
      "https://apexgrid.example",
    );
    expect(normalizeOrigin("not an origin")).toBeNull();
  });

  it("accepts exactly the configured origins", () => {
    expect(
      isAllowedOrigin("http://localhost:3000", ["http://localhost:3000/"]),
    ).toBe(true);
    expect(
      isAllowedOrigin("https://apexgrid.example", ["https://apexgrid.example"]),
    ).toBe(true);
  });

  it("rejects missing, invalid and different origins", () => {
    expect(isAllowedOrigin(null, ["https://apexgrid.example"])).toBe(false);
    expect(isAllowedOrigin("", ["https://apexgrid.example"])).toBe(false);
    expect(isAllowedOrigin("null", ["https://apexgrid.example"])).toBe(false);
    expect(
      isAllowedOrigin("https://evil.example", ["https://apexgrid.example"]),
    ).toBe(false);
    expect(
      isAllowedOrigin("http://localhost:3001", ["http://localhost:3000"]),
    ).toBe(false);
    expect(
      isAllowedOrigin("http://apexgrid.example", ["https://apexgrid.example"]),
    ).toBe(false);
  });

  it("uses Origin first, then APP_URL for proxied requests", () => {
    const sameOrigin = new Request("http://localhost:3000/api/auth/logout", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(isRequestOriginAllowed(sameOrigin, "http://localhost:3000")).toBe(
      true,
    );

    const proxied = new Request("http://app:3000/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://apexgrid.example" },
    });
    expect(isRequestOriginAllowed(proxied, "https://apexgrid.example")).toBe(
      true,
    );

    const missing = new Request("http://localhost:3000/api/auth/logout", {
      method: "POST",
    });
    expect(isRequestOriginAllowed(missing, "http://localhost:3000")).toBe(
      false,
    );
  });
});

describe("getClientIp", () => {
  it("prefers Cloudflare, then X-Real-IP, then the first X-Forwarded-For", () => {
    const cloudflare = new Headers({
      "cf-connecting-ip": "203.0.113.10",
      "x-real-ip": "203.0.113.11",
      "x-forwarded-for": "203.0.113.12, 10.0.0.1",
    });
    expect(getClientIp(cloudflare)).toBe("203.0.113.10");

    const realIp = new Headers({
      "x-real-ip": "203.0.113.11",
      "x-forwarded-for": "203.0.113.12, 10.0.0.1",
    });
    expect(getClientIp(realIp)).toBe("203.0.113.11");

    const forwarded = new Headers({
      "x-forwarded-for": " 203.0.113.12 , 10.0.0.1",
    });
    expect(getClientIp(forwarded)).toBe("203.0.113.12");
  });

  it("ignores spoofable headers unless the proxy is trusted", () => {
    const headers = new Headers({
      "x-real-ip": "203.0.113.11",
      "x-forwarded-for": "203.0.113.12",
      "cf-connecting-ip": "203.0.113.10",
    });
    expect(getClientIp(headers, false)).toBe("203.0.113.10");
    expect(
      getClientIp(new Headers({ "x-real-ip": "203.0.113.11" }), false),
    ).toBe("unknown");
  });

  it("falls back to unknown for missing or invalid values", () => {
    expect(getClientIp(new Headers())).toBe("unknown");
    expect(
      getClientIp(new Headers({ "cf-connecting-ip": "x".repeat(100) })),
    ).toBe("unknown");
    expect(getClientIp(new Headers({ "x-real-ip": "not-an-ip" }))).toBe(
      "unknown",
    );
  });

  it("defaults proxy trust to the deployment environment", () => {
    expect(trustedProxyHeaders({ NODE_ENV: "development" })).toBe(true);
    expect(trustedProxyHeaders({ NODE_ENV: "production" })).toBe(false);
    expect(
      trustedProxyHeaders({ NODE_ENV: "production", TRUST_PROXY_HEADERS: "1" }),
    ).toBe(true);
  });
});

describe("no-store JSON responses", () => {
  it("marks auth and error responses as non-cacheable", () => {
    expect(noStoreJson({ ok: true }).headers.get("Cache-Control")).toBe(
      "no-store",
    );
    expect(invalidInput().headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("rate-limit windows", () => {
  it("floors the clock to the fixed window", () => {
    const now = new Date("2026-01-01T10:00:05.500Z");
    expect(getWindowStart(now, 600).toISOString()).toBe(
      "2026-01-01T10:00:00.000Z",
    );
    expect(getWindowStart(now, 3600).toISOString()).toBe(
      "2026-01-01T10:00:00.000Z",
    );
  });

  it("computes the retry delay until the end of the window", () => {
    const now = new Date("2026-01-01T10:00:05.000Z");
    const windowStart = getWindowStart(now, 600);
    expect(getRetryAfterSeconds(now, windowStart, 600)).toBe(595);
  });

  it("rejects invalid windows", () => {
    expect(() => getWindowStart(new Date(), 0)).toThrow(/Invalid/);
    expect(() => getWindowStart(new Date(), -10)).toThrow(/Invalid/);
    expect(() => getWindowStart(new Date(), 1.5)).toThrow(/Invalid/);
  });

  it("hashes e-mails in rate-limit keys", () => {
    const key = emailRateLimitKey("florian@example.com");
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("florian");
    expect(key).toBe(emailRateLimitKey("florian@example.com"));
    expect(key).not.toBe(emailRateLimitKey("other@example.com"));
  });
});
