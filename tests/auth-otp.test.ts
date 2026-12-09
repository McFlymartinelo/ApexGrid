import { describe, expect, it } from "vitest";

import {
  generateOtpCode,
  hashOtpCode,
  isOtpCodeFormat,
  isOtpExpired,
  otpExpiresAt,
  verifyOtpHash,
} from "@/lib/auth/otp";

const SECRET = "test-otp-secret-0123456789-abcdefgh";

describe("generateOtpCode (§5)", () => {
  it("always produces six digits, including leading zeros", () => {
    for (let index = 0; index < 500; index += 1) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
      expect(isOtpCodeFormat(code)).toBe(true);
    }
  });
});

describe("hashOtpCode (§5)", () => {
  it("hashes email + code with HMAC-SHA256, never the raw code", () => {
    const hash = hashOtpCode("florian@example.com", "482910", SECRET);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain("482910");
    expect(hash).toBe(hashOtpCode("florian@example.com", "482910", SECRET));
  });

  it("changes with the e-mail, the code or the secret", () => {
    const base = hashOtpCode("florian@example.com", "482910", SECRET);
    expect(hashOtpCode("other@example.com", "482910", SECRET)).not.toBe(base);
    expect(hashOtpCode("florian@example.com", "482911", SECRET)).not.toBe(base);
    expect(hashOtpCode("florian@example.com", "482910", `${SECRET}x`)).not.toBe(
      base,
    );
  });

  it("verifies in constant time and rejects malformed digests", () => {
    const hash = hashOtpCode("florian@example.com", "482910", SECRET);
    expect(
      verifyOtpHash("florian@example.com", "482910", hash, SECRET),
    ).toBe(true);
    expect(
      verifyOtpHash("florian@example.com", "000000", hash, SECRET),
    ).toBe(false);
    expect(
      verifyOtpHash("other@example.com", "482910", hash, SECRET),
    ).toBe(false);
    expect(verifyOtpHash("florian@example.com", "482910", "abcd", SECRET)).toBe(
      false,
    );
  });
});

describe("OTP expiry (§5)", () => {
  const now = new Date("2026-01-01T10:00:00.000Z");

  it("expires exactly 10 minutes after creation", () => {
    const expiresAt = otpExpiresAt(now);
    expect(expiresAt.getTime() - now.getTime()).toBe(10 * 60 * 1000);
    expect(
      isOtpExpired(expiresAt, new Date(now.getTime() + 599_999)),
    ).toBe(false);
    expect(isOtpExpired(expiresAt, new Date(now.getTime() + 600_000))).toBe(
      true,
    );
  });
});
