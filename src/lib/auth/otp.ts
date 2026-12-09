import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { OTP_LENGTH, OTP_TTL_SECONDS } from "./constants";

export function generateOtpCode(): string {
  return randomInt(0, 10 ** OTP_LENGTH)
    .toString()
    .padStart(OTP_LENGTH, "0");
}

export function isOtpCodeFormat(code: string): boolean {
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code);
}

/**
 * §5 — `HMAC-SHA256(secret, email + code)`.
 * The code itself is never stored, only this digest.
 */
export function hashOtpCode(
  email: string,
  code: string,
  secret: string,
): string {
  if (!secret) throw new Error("OTP secret is empty.");
  return createHmac("sha256", secret).update(`${email}${code}`).digest("hex");
}

/** Constant-time comparison of a submitted code against the stored digest. */
export function verifyOtpHash(
  email: string,
  code: string,
  expectedHashHex: string,
  secret: string,
): boolean {
  const expected = Buffer.from(expectedHashHex, "hex");
  if (expected.length !== 32) return false;

  const actual = Buffer.from(hashOtpCode(email, code, secret), "hex");
  return timingSafeEqual(actual, expected);
}

export function otpExpiresAt(now: Date): Date {
  return new Date(now.getTime() + OTP_TTL_SECONDS * 1000);
}

/** Expired as soon as `now >= expires_at`. */
export function isOtpExpired(expiresAt: Date, now: Date): boolean {
  return now.getTime() >= expiresAt.getTime();
}
