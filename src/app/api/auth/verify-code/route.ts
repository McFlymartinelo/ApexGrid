import { NextResponse } from "next/server";
import { z } from "zod";

import { EMAIL_MAX_LENGTH } from "@/lib/auth/constants";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { createAuthRepository } from "@/lib/auth/repository";
import {
  createSessionToken,
  createSignupTicket,
  sessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "@/lib/auth/session";
import { otpSecret, sessionSecret } from "@/lib/auth/secrets";
import { verifyOtp } from "@/lib/auth/service";
import { signupCode } from "@/lib/auth/signup-code";
import { getDb } from "@/lib/db";
import {
  ensureSameOrigin,
  handleApiError,
  invalidInput,
  noStoreJson,
  parseBody,
} from "@/lib/http/api";
import { getClientIp, trustedProxyHeaders } from "@/lib/http/client-ip";
import { serverEnv } from "@/lib/env";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(EMAIL_MAX_LENGTH),
  code: z.string().regex(/^\d{6}$/),
});

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const body = parseBody(bodySchema, await request.json().catch(() => null));
  if (!body) return invalidInput();

  try {
    const now = new Date();
    const db = getDb();
    const result = await verifyOtp(
      {
        repo: createAuthRepository(db),
        rateLimiter: createDrizzleRateLimiter(db),
        now,
        otpSecret: otpSecret(),
      },
      {
        email: body.email,
        code: body.code,
        ip: getClientIp(request.headers, trustedProxyHeaders()),
      },
    );

    const secret = sessionSecret();

    if (result.kind === "session") {
      const token = await createSessionToken({
        userId: result.user.id,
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
    }

    const ticket = await createSignupTicket({
      email: result.email,
      secret,
      now,
    });
    return noStoreJson({
      status: "signup",
      ticket,
      inviteRequired: signupCode() !== null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
