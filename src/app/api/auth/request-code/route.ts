import { NextResponse } from "next/server";
import { z } from "zod";

import { createSendOtp } from "@/lib/auth/brevo";
import { EMAIL_MAX_LENGTH } from "@/lib/auth/constants";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { createAuthRepository } from "@/lib/auth/repository";
import { otpSecret } from "@/lib/auth/secrets";
import { requestOtp } from "@/lib/auth/service";
import { getDb } from "@/lib/db";
import {
  ensureSameOrigin,
  handleApiError,
  invalidInput,
  noStoreJson,
  parseBody,
} from "@/lib/http/api";
import { getClientIp, trustedProxyHeaders } from "@/lib/http/client-ip";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(EMAIL_MAX_LENGTH),
});

export async function POST(request: Request): Promise<NextResponse> {
  const csrf = ensureSameOrigin(request);
  if (csrf) return csrf;

  const body = parseBody(bodySchema, await request.json().catch(() => null));
  if (!body) return invalidInput();

  try {
    const db = getDb();
    await requestOtp(
      {
        repo: createAuthRepository(db),
        rateLimiter: createDrizzleRateLimiter(db),
        sendOtp: createSendOtp(),
        now: new Date(),
        otpSecret: otpSecret(),
      },
      {
        email: body.email,
        ip: getClientIp(request.headers, trustedProxyHeaders()),
      },
    );

    // Identical response whether the account exists or not.
    return noStoreJson({ ok: true }, { status: 202 });
  } catch (error) {
    return handleApiError(error);
  }
}
