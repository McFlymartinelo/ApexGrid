import { NextResponse } from "next/server";
import type { ZodType } from "zod";

import { AuthError } from "../auth/types";
import { serverEnv } from "../env";
import { isRequestOriginAllowed } from "./origin";

/**
 * Authentication responses carry codes, tickets and session cookies: they
 * must never be stored by a browser or an intermediary cache.
 */
export function noStoreJson(body: unknown, init?: ResponseInit): NextResponse {
  const headers = new Headers(init?.headers);
  headers.set("Cache-Control", "no-store");
  return NextResponse.json(body, { ...init, headers });
}

export function invalidInput(): NextResponse {
  return noStoreJson({ error: "INVALID_INPUT" }, { status: 400 });
}

export function forbiddenOrigin(): NextResponse {
  return noStoreJson({ error: "FORBIDDEN_ORIGIN" }, { status: 403 });
}

/**
 * CSRF guard for route handlers (§7): the Origin header must match APP_URL or
 * the request origin. SameSite=Lax is a second layer.
 */
export function ensureSameOrigin(request: Request): NextResponse | null {
  if (!isRequestOriginAllowed(request, serverEnv().APP_URL)) {
    return forbiddenOrigin();
  }
  return null;
}

export function parseBody<T>(
  schema: ZodType<T>,
  value: unknown,
): T | null {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof AuthError) {
    const headers = new Headers();
    if (error.retryAfterSeconds !== undefined) {
      headers.set("Retry-After", String(error.retryAfterSeconds));
    }
    return noStoreJson(
      {
        error: error.code,
        ...(error.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: error.retryAfterSeconds }
          : {}),
      },
      { status: error.status, headers },
    );
  }

  console.error(
    "[auth] unexpected route error:",
    error instanceof Error ? error.message : "unknown",
  );
  return noStoreJson({ error: "INTERNAL" }, { status: 500 });
}
