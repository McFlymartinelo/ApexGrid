import { NextResponse } from "next/server";

import {
  clearSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { serverEnv } from "@/lib/env";
import { ensureSameOrigin } from "@/lib/http/api";

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    SESSION_COOKIE_NAME,
    "",
    clearSessionCookieOptions(serverEnv().APP_URL),
  );
  return response;
}
