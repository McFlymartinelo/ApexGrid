import { NextResponse } from "next/server";
import { z } from "zod";

import { createSendOtp } from "@/lib/auth/brevo";
import { createDrizzleRateLimiter } from "@/lib/auth/rate-limit";
import { createAuthRepository } from "@/lib/auth/repository";
import { otpSecret } from "@/lib/auth/secrets";
import { requestOtp } from "@/lib/auth/service";
import { getDb } from "@/lib/db";
import {
  ensureSameOrigin,
  handleApiError,
  invalidInput,
  parseBody,
} from "@/lib/http/api";
import { getClientIp } from "@/lib/http/client-ip";

const bodySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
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
      { email: body.email, ip: getClientIp(request.headers) },
    );

    // Identical response whether the account exists or not.
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (error) {
    return handleApiError(error);
  }
}
