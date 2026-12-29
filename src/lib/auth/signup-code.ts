import { createHash, timingSafeEqual } from "node:crypto";

/** Phones capitalise and add spaces: neither matters. */
const digest = (code: string) =>
  createHash("sha256").update(code.trim().toLowerCase()).digest();

/** Shared code asked for when creating an account; null = open sign-up. */
export function signupCode(): string | null {
  return process.env.SIGNUP_CODE?.trim() || null;
}

export function isSignupCodeValid(
  expected: string | null,
  given: string | undefined,
): boolean {
  if (expected === null) return true;
  return given !== undefined && timingSafeEqual(digest(expected), digest(given));
}
