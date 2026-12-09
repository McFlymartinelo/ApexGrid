import { cache } from "react";
import { cookies } from "next/headers";

import { getDb } from "../db";
import { adminEmails } from "../env";
import { createAuthRepository } from "./repository";
import { SESSION_COOKIE_NAME, verifySessionToken } from "./session";
import { sessionSecret } from "./secrets";
import type { AuthUser } from "./types";

/**
 * Resolves the signed cookie into a user. Memoised per request by React so a
 * layout, a page and a header share the same database lookup.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = await verifySessionToken(token, sessionSecret());
  if (!payload) return null;

  return createAuthRepository(getDb()).findUserById(payload.userId);
});

export async function isAdminViewer(): Promise<boolean> {
  const user = await getCurrentUser();
  return user !== null && adminEmails().has(user.email);
}
