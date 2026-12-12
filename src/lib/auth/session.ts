import { SignJWT, jwtVerify } from "jose";

import {
  EMAIL_MAX_LENGTH,
  SESSION_AUDIENCE,
  SESSION_COOKIE_NAME,
  SESSION_ISSUER,
  SESSION_TTL_SECONDS,
  SIGNUP_AUDIENCE,
  SIGNUP_TICKET_TTL_SECONDS,
} from "./constants";
import { requireSecret } from "./secrets";

export type SessionPayload = { userId: string };
export type SignupTicketPayload = { email: string };

function secretKey(secret: string): Uint8Array {
  // Also enforces the 32-byte minimum.
  requireSecret("SESSION_SECRET", secret);
  return new TextEncoder().encode(secret);
}

function nowSeconds(now: Date): number {
  return Math.floor(now.getTime() / 1000);
}

/** HS256 session token, valid 30 days (§5). */
export async function createSessionToken(input: {
  userId: string;
  secret: string;
  now?: Date;
}): Promise<string> {
  const issuedAt = nowSeconds(input.now ?? new Date());
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(input.userId)
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_TTL_SECONDS)
    .sign(secretKey(input.secret));
}

export async function verifySessionToken(
  token: string,
  secret: string,
  now: Date = new Date(),
): Promise<SessionPayload | null> {
  const key = secretKey(secret);
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SESSION_AUDIENCE,
      currentDate: now,
    });
    if (typeof payload.sub !== "string" || payload.sub.length === 0) {
      return null;
    }
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

/**
 * Short-lived proof that an e-mail was verified, used only to collect the
 * display name for a new account. It cannot be used as a session token.
 */
export async function createSignupTicket(input: {
  email: string;
  secret: string;
  now?: Date;
}): Promise<string> {
  const issuedAt = nowSeconds(input.now ?? new Date());
  return new SignJWT({ email: input.email })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(SESSION_ISSUER)
    .setAudience(SIGNUP_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SIGNUP_TICKET_TTL_SECONDS)
    .sign(secretKey(input.secret));
}

export async function verifySignupTicket(
  ticket: string,
  secret: string,
  now: Date = new Date(),
): Promise<SignupTicketPayload | null> {
  const key = secretKey(secret);
  try {
    const { payload } = await jwtVerify(ticket, key, {
      algorithms: ["HS256"],
      issuer: SESSION_ISSUER,
      audience: SIGNUP_AUDIENCE,
      currentDate: now,
    });
    if (
      typeof payload.email !== "string" ||
      payload.email.length === 0 ||
      payload.email.length > EMAIL_MAX_LENGTH
    ) {
      return null;
    }
    return { email: payload.email };
  } catch {
    return null;
  }
}

export type SessionCookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
};

/**
 * `Secure` is always on over HTTPS. It stays off for local HTTP development
 * (`APP_URL=http://localhost:3000`), where a Secure cookie would be discarded
 * by some browsers.
 */
export function sessionCookieOptions(appUrl: string): SessionCookieOptions {
  let secure = false;
  try {
    secure = new URL(appUrl).protocol === "https:";
  } catch {
    secure = false;
  }
  return {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  };
}

export function clearSessionCookieOptions(
  appUrl: string,
): SessionCookieOptions {
  return { ...sessionCookieOptions(appUrl), maxAge: 0 };
}

export { SESSION_COOKIE_NAME };
