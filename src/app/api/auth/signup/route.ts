import { NextResponse } from "next/server";
import { z } from "zod";

import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { createAuthRepository } from "@/lib/auth/repository";
import {
  createSessionToken,
  sessionCookieOptions,
  SESSION_COOKIE_NAME,
  verifySignupTicket,
} from "@/lib/auth/session";
import { sessionSecret } from "@/lib/auth/secrets";
import { completeSignup } from "@/lib/auth/service";
import { signupCode } from "@/lib/auth/signup-code";
import { getDb } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import {
  ensureSameOrigin,
  handleApiError,
  invalidInput,
  noStoreJson,
  parseBody,
} from "@/lib/http/api";
import { getClientIp, trustedProxyHeaders } from "@/lib/http/client-ip";

const bodySchema = z.object({
  ticket: z.string().min(20).max(4096),
  displayName: z.string().trim().min(2).max(32),
  inviteCode: z.string().max(100).optional(),
});

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const body = parseBody(bodySchema, await request.json().catch(() => null));
  if (!body) return invalidInput();

  try {
    const now = new Date();
    const secret = sessionSecret();
    const ticket = await verifySignupTicket(body.ticket, secret, now);
    if (!ticket) {
      return NextResponse.json({ error: "INVALID_TICKET" }, { status: 401 });
    }

    const db = getDb();
    const user = await completeSignup(
      {
        repo: createAuthRepository(db),
        rateLimiter: createDrizzleRateLimiter(db),
        now,
        signupCode: signupCode(),
      },
      {
        email: ticket.email,
        displayName: body.displayName,
        inviteCode: body.inviteCode,
        ip: getClientIp(request.headers, trustedProxyHeaders()),
      },
    );

    const token = await createSessionToken({
      userId: user.id,
      secret,
      now,
    });
    const response = noStoreJson({ status: "session" });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      sessionCookieOptions(serverEnv().APP_URL),
    );
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
