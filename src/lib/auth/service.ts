import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
  OTP_MAX_ATTEMPTS,
} from "./constants";
import { generateOtpCode, hashOtpCode, isOtpExpired, otpExpiresAt, verifyOtpHash } from "./otp";
import { AUTH_RATE_LIMITS, emailRateLimitKey, type RateLimitPolicy } from "./rate-limit";
import {
  AuthError,
  type AuthBaseDeps,
  type AuthUser,
  type CompleteSignupDeps,
  type RequestOtpDeps,
  type VerifyOtpDeps,
  type VerifyOtpResult,
} from "./types";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function stripDiacritics(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Two-letter avatar seed, e.g. "Florian Demo" → "FD". */
export function makeAvatarSeed(displayName: string, email: string): string {
  const cleaned = stripDiacritics(displayName).trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const fromName =
    words.length >= 2
      ? `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`
      : (words[0] ?? "").slice(0, 2);
  const normalizedName = fromName.replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  if (normalizedName.length >= 2) return normalizedName.slice(0, 2);

  const fromEmail = (email.split("@")[0] ?? "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 2)
    .toUpperCase();

  return `${normalizedName}${fromEmail}`.padEnd(2, "A").slice(0, 2);
}

async function consumeLimit(
  deps: AuthBaseDeps,
  key: string,
  policy: RateLimitPolicy,
): Promise<void> {
  const result = await deps.rateLimiter.consume({
    key,
    limit: policy.limit,
    windowSeconds: policy.windowSeconds,
    now: deps.now,
  });
  if (!result.allowed) {
    throw new AuthError("RATE_LIMITED", 429, result.retryAfterSeconds);
  }
}

/**
 * §5 — Requests a code for an e-mail. The result and side effects are
 * identical whether the account exists or not (no enumeration).
 */
export async function requestOtp(
  deps: RequestOtpDeps,
  input: { email: string; ip: string },
): Promise<void> {
  const email = normalizeEmail(input.email);

  await consumeLimit(deps, `otp:ip:${input.ip}`, AUTH_RATE_LIMITS.requestPerIp);
  await consumeLimit(
    deps,
    `otp:email:${emailRateLimitKey(email)}`,
    AUTH_RATE_LIMITS.requestPerEmail,
  );

  const user = await deps.repo.findUserByEmail(email);
  const code = (deps.codeGenerator ?? generateOtpCode)();

  // Only the latest code stays valid.
  await deps.repo.invalidateChallenges(email, deps.now);

  const challenge = await deps.repo.createChallenge({
    userId: user?.id ?? null,
    email,
    codeHash: hashOtpCode(email, code, deps.otpSecret),
    expiresAt: otpExpiresAt(deps.now),
    createdAt: deps.now,
  });

  try {
    await deps.sendOtp({ email, code });
  } catch {
    // Do not leave an unusable challenge behind.
    await deps.repo.consumeChallenge(challenge.id, deps.now);
    throw new AuthError("SEND_FAILED", 502);
  }
}

/**
 * §5 — Verifies a code: expiry, 5 attempts, single use.
 * Returns a session for a known account, or a sign-up email otherwise.
 */
export async function verifyOtp(
  deps: VerifyOtpDeps,
  input: { email: string; code: string; ip: string },
): Promise<VerifyOtpResult> {
  const email = normalizeEmail(input.email);

  await consumeLimit(
    deps,
    `otp-verify:ip:${input.ip}`,
    AUTH_RATE_LIMITS.verifyPerIp,
  );
  await consumeLimit(
    deps,
    `otp-verify:email:${emailRateLimitKey(email)}`,
    AUTH_RATE_LIMITS.verifyPerEmail,
  );

  const challenge = await deps.repo.findLatestOpenChallenge(email);
  if (!challenge) {
    throw new AuthError("CODE_INVALID", 401);
  }
  if (isOtpExpired(challenge.expiresAt, deps.now)) {
    throw new AuthError("CODE_EXPIRED", 401);
  }
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
    throw new AuthError("TOO_MANY_ATTEMPTS", 429);
  }

  if (
    !verifyOtpHash(
      challenge.email,
      input.code,
      challenge.codeHash,
      deps.otpSecret,
    )
  ) {
    const attempts = await deps.repo.incrementAttempts(challenge.id);
    if (attempts >= OTP_MAX_ATTEMPTS) {
      throw new AuthError("TOO_MANY_ATTEMPTS", 429);
    }
    throw new AuthError("CODE_INVALID", 401);
  }

  // Single use, even under concurrent submissions.
  const consumed = await deps.repo.consumeChallenge(challenge.id, deps.now);
  if (!consumed) {
    throw new AuthError("CODE_INVALID", 401);
  }

  if (challenge.userId) {
    const user = await deps.repo.findUserById(challenge.userId);
    if (user) return { kind: "session", user };
  }

  // Only said once the e-mail is verified: a stranger cannot probe the list.
  if (!deps.maySignUp(challenge.email)) {
    throw new AuthError("SIGNUP_CLOSED", 403);
  }

  return { kind: "signup", email: challenge.email };
}

/** Creates the account once the e-mail has been verified (signup ticket). */
export async function completeSignup(
  deps: CompleteSignupDeps,
  input: { email: string; displayName: string; ip: string },
): Promise<AuthUser> {
  const email = normalizeEmail(input.email);
  const displayName = normalizeDisplayName(input.displayName);

  if (
    displayName.length < DISPLAY_NAME_MIN_LENGTH ||
    displayName.length > DISPLAY_NAME_MAX_LENGTH ||
    /[\u0000-\u001F\u007F]/.test(displayName)
  ) {
    throw new AuthError("INVALID_DISPLAY_NAME", 400);
  }

  await consumeLimit(deps, `signup:ip:${input.ip}`, AUTH_RATE_LIMITS.signupPerIp);

  const existing = await deps.repo.findUserByEmail(email);
  if (existing) return existing;

  // The list may have changed since the ticket was issued.
  if (!deps.maySignUp(email)) throw new AuthError("SIGNUP_CLOSED", 403);

  return deps.repo.createUser({
    email,
    displayName,
    avatarSeed: makeAvatarSeed(displayName, email),
  });
}
