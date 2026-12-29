import { describe, expect, it, vi } from "vitest";

import { OTP_MAX_ATTEMPTS } from "@/lib/auth/constants";
import { hashOtpCode } from "@/lib/auth/otp";
import { emailRateLimitKey } from "@/lib/auth/rate-limit";
import {
  completeSignup,
  makeAvatarSeed,
  requestOtp,
  verifyOtp,
} from "@/lib/auth/service";
import { maySignUp } from "@/lib/env";
import type {
  CompleteSignupDeps,
  RequestOtpDeps,
  VerifyOtpDeps,
} from "@/lib/auth/types";
import {
  createDeniedRateLimiter,
  createMemoryAuthRepository,
  createMemoryRateLimiter,
  createSendSpy,
  makeUser,
  TEST_OTP_SECRET,
} from "./helpers/fake-auth";

const NOW = new Date("2026-01-01T10:00:00.000Z");
const IP = "203.0.113.42";

function setup(options?: {
  maySignUp?: (email: string) => boolean;
  users?: ReturnType<typeof makeUser>[];
  codes?: string[];
}) {
  const { repo, users, challenges } = createMemoryAuthRepository(
    options?.users ?? [],
  );
  const { limiter, calls } = createMemoryRateLimiter();
  const sender = createSendSpy();
  const maySignUp = options?.maySignUp ?? (() => true);
  const codes = [...(options?.codes ?? ["123456"])];

  const requestDeps: RequestOtpDeps = {
    repo,
    rateLimiter: limiter,
    sendOtp: sender.send,
    now: NOW,
    otpSecret: TEST_OTP_SECRET,
    codeGenerator: () => codes.shift() ?? "000000",
  };

  function verifyDeps(now: Date = NOW): VerifyOtpDeps {
    return {
      repo,
      rateLimiter: limiter,
      now,
      otpSecret: TEST_OTP_SECRET,
      maySignUp,
    };
  }

  function signupDeps(now: Date = NOW): CompleteSignupDeps {
    return { repo, rateLimiter: limiter, now, maySignUp };
  }

  return {
    repo,
    users,
    challenges,
    limiter,
    calls,
    sender,
    requestDeps,
    verifyDeps,
    signupDeps,
  };
}

describe("requestOtp (§5)", () => {
  it("creates a 10-minute challenge and sends a code for an unknown email", async () => {
    const ctx = setup();
    await requestOtp(ctx.requestDeps, {
      email: "  Florian@Example.com ",
      ip: IP,
    });

    expect(ctx.users.size).toBe(0);
    expect(ctx.sender.sent).toEqual([
      { email: "florian@example.com", code: "123456" },
    ]);

    const challenge = ctx.challenges[0]!;
    expect(challenge.userId).toBeNull();
    expect(challenge.email).toBe("florian@example.com");
    expect(challenge.attempts).toBe(0);
    expect(challenge.expiresAt.getTime() - NOW.getTime()).toBe(600_000);
    expect(challenge.codeHash).toBe(
      hashOtpCode("florian@example.com", "123456", TEST_OTP_SECRET),
    );
    expect(challenge.codeHash).not.toContain("123456");
  });

  it("behaves identically for a known email, without creating anything", async () => {
    const user = makeUser();
    const ctx = setup({ users: [user] });

    await expect(
      requestOtp(ctx.requestDeps, { email: user.email, ip: IP }),
    ).resolves.toBeUndefined();

    expect(ctx.sender.sent).toHaveLength(1);
    expect(ctx.challenges[0]?.userId).toBe(user.id);
    expect(ctx.users.size).toBe(1);
  });

  it("does not reveal whether the account exists", async () => {
    const known = setup({ users: [makeUser()] });
    const unknown = setup();

    const knownResult = await requestOtp(known.requestDeps, {
      email: "florian@example.com",
      ip: IP,
    });
    const unknownResult = await requestOtp(unknown.requestDeps, {
      email: "unknown@example.com",
      ip: IP,
    });

    expect(knownResult).toBeUndefined();
    expect(unknownResult).toBeUndefined();
    expect(known.sender.sent).toHaveLength(1);
    expect(unknown.sender.sent).toHaveLength(1);
    expect(unknown.users.size).toBe(0);
  });

  it("invalidates the previous code when a new one is requested", async () => {
    const ctx = setup({ codes: ["111111", "222222"] });

    await requestOtp(ctx.requestDeps, { email: "florian@example.com", ip: IP });
    await requestOtp(ctx.requestDeps, { email: "florian@example.com", ip: IP });

    expect(ctx.challenges[0]?.consumedAt).not.toBeNull();
    expect(ctx.challenges[1]?.consumedAt).toBeNull();

    await expect(
      verifyOtp(ctx.verifyDeps(), {
        email: "florian@example.com",
        code: "111111",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "CODE_INVALID" });

    const result = await verifyOtp(ctx.verifyDeps(), {
      email: "florian@example.com",
      code: "222222",
      ip: IP,
    });
    expect(result.kind).toBe("signup");
  });

  it("consumes the challenge when the e-mail cannot be sent", async () => {
    const ctx = setup();
    ctx.sender.failWith(new Error("SMTP unavailable"));

    await expect(
      requestOtp(ctx.requestDeps, { email: "florian@example.com", ip: IP }),
    ).rejects.toMatchObject({ code: "SEND_FAILED", status: 502 });

    expect(ctx.challenges[0]?.consumedAt).not.toBeNull();
  });

  it("applies the per-IP and per-email rate limits", async () => {
    const ctx = setup();
    await requestOtp(ctx.requestDeps, { email: "florian@example.com", ip: IP });

    expect(ctx.calls[0]).toMatchObject({
      key: `otp:ip:${IP}`,
      limit: 20,
      windowSeconds: 600,
    });
    expect(ctx.calls[1]).toMatchObject({
      key: `otp:email:${emailRateLimitKey("florian@example.com")}`,
      limit: 5,
      windowSeconds: 600,
    });
    expect(ctx.calls[1]?.key).not.toContain("florian@example.com");
  });

  it("stops before sending when the limiter denies", async () => {
    const ctx = setup();
    const deniedDeps: RequestOtpDeps = {
      ...ctx.requestDeps,
      rateLimiter: createDeniedRateLimiter(),
    };

    await expect(
      requestOtp(deniedDeps, { email: "florian@example.com", ip: IP }),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
      retryAfterSeconds: 120,
    });

    expect(ctx.sender.sent).toHaveLength(0);
    expect(ctx.challenges).toHaveLength(0);
  });
});

describe("verifyOtp (§5)", () => {
  async function requested(options?: {
    users?: ReturnType<typeof makeUser>[];
    codes?: string[];
  }) {
    const ctx = setup(options);
    await requestOtp(ctx.requestDeps, {
      email: options?.users?.[0]?.email ?? "florian@example.com",
      ip: IP,
    });
    return ctx;
  }

  it("returns a session for a known account and consumes the code", async () => {
    const user = makeUser();
    const ctx = await requested({ users: [user] });

    const result = await verifyOtp(ctx.verifyDeps(), {
      email: user.email,
      code: "123456",
      ip: IP,
    });

    expect(result).toEqual({ kind: "session", user });
    expect(ctx.challenges[0]?.consumedAt).not.toBeNull();
  });

  it("returns a signup step for an unknown email", async () => {
    const ctx = await requested();
    const result = await verifyOtp(ctx.verifyDeps(), {
      email: "florian@example.com",
      code: "123456",
      ip: IP,
    });

    expect(result).toEqual({
      kind: "signup",
      email: "florian@example.com",
    });
    expect(ctx.users.size).toBe(0);
  });

  it("is single use", async () => {
    const ctx = await requested();
    await verifyOtp(ctx.verifyDeps(), {
      email: "florian@example.com",
      code: "123456",
      ip: IP,
    });

    await expect(
      verifyOtp(ctx.verifyDeps(), {
        email: "florian@example.com",
        code: "123456",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "CODE_INVALID" });
  });

  it("increments attempts and still accepts the 5th correct attempt", async () => {
    const ctx = await requested();

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expect(
        verifyOtp(ctx.verifyDeps(), {
          email: "florian@example.com",
          code: "000000",
          ip: IP,
        }),
      ).rejects.toMatchObject({ code: "CODE_INVALID" });
    }

    expect(ctx.challenges[0]?.attempts).toBe(4);

    const result = await verifyOtp(ctx.verifyDeps(), {
      email: "florian@example.com",
      code: "123456",
      ip: IP,
    });
    expect(result.kind).toBe("signup");
  });

  it("locks after 5 wrong attempts, even with the correct code", async () => {
    const ctx = await requested();

    for (let attempt = 1; attempt < OTP_MAX_ATTEMPTS; attempt += 1) {
      await expect(
        verifyOtp(ctx.verifyDeps(), {
          email: "florian@example.com",
          code: "000000",
          ip: IP,
        }),
      ).rejects.toMatchObject({ code: "CODE_INVALID" });
    }

    await expect(
      verifyOtp(ctx.verifyDeps(), {
        email: "florian@example.com",
        code: "000000",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_ATTEMPTS" });

    expect(ctx.challenges[0]?.attempts).toBe(5);
    expect(ctx.challenges[0]?.consumedAt).toBeNull();

    await expect(
      verifyOtp(ctx.verifyDeps(), {
        email: "florian@example.com",
        code: "123456",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_ATTEMPTS" });
  });

  it("rejects a code exactly at its 10-minute expiry", async () => {
    const ctx = await requested();
    const expiredAt = new Date(NOW.getTime() + 600_000);

    await expect(
      verifyOtp(ctx.verifyDeps(expiredAt), {
        email: "florian@example.com",
        code: "123456",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "CODE_EXPIRED" });
  });

  it("applies rate limits before touching the challenge", async () => {
    const ctx = await requested();
    const denied: VerifyOtpDeps = {
      repo: ctx.repo,
      rateLimiter: createDeniedRateLimiter(),
      now: NOW,
      otpSecret: TEST_OTP_SECRET,
      maySignUp: () => true,
    };

    await expect(
      verifyOtp(denied, {
        email: "florian@example.com",
        code: "123456",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });

    expect(ctx.challenges[0]?.attempts).toBe(0);
    expect(ctx.challenges[0]?.consumedAt).toBeNull();
  });

  it("uses the verify rate-limit keys", async () => {
    const ctx = await requested();
    ctx.calls.length = 0;

    await verifyOtp(ctx.verifyDeps(), {
      email: "florian@example.com",
      code: "123456",
      ip: IP,
    });

    expect(ctx.calls.map((call) => call.key)).toEqual([
      `otp-verify:ip:${IP}`,
      `otp-verify:email:${emailRateLimitKey("florian@example.com")}`,
    ]);
  });
});

describe("completeSignup (§5)", () => {
  it("creates the account with a normalized name and avatar seed", async () => {
    const ctx = setup();
    const user = await completeSignup(ctx.signupDeps(), {
      email: "  Florian@Example.com ",
      displayName: "  Florian   Demo ",
      ip: IP,
    });

    expect(user).toMatchObject({
      email: "florian@example.com",
      displayName: "Florian Demo",
      avatarSeed: "FD",
    });
    expect(ctx.users.size).toBe(1);
  });

  it("returns the existing account instead of duplicating it", async () => {
    const existing = makeUser();
    const ctx = setup({ users: [existing] });

    const user = await completeSignup(ctx.signupDeps(), {
      email: existing.email,
      displayName: "Autre Nom",
      ip: IP,
    });

    expect(user).toEqual(existing);
    expect(ctx.users.size).toBe(1);
  });

  it.each(["", "A", "   ", "x".repeat(33)])(
    "rejects the invalid display name %j",
    async (displayName) => {
      const ctx = setup();
      await expect(
        completeSignup(ctx.signupDeps(), {
          email: "florian@example.com",
          displayName,
          ip: IP,
        }),
      ).rejects.toMatchObject({ code: "INVALID_DISPLAY_NAME" });
    },
  );

  it("rate limits signup attempts by IP", async () => {
    const ctx = setup();
    const denied: CompleteSignupDeps = {
      repo: ctx.repo,
      rateLimiter: createDeniedRateLimiter(),
      now: NOW,
      maySignUp: () => true,
    };

    await expect(
      completeSignup(denied, {
        email: "florian@example.com",
        displayName: "Florian Demo",
        ip: IP,
      }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });

    expect(ctx.users.size).toBe(0);
  });
});

describe("invitation list (SIGNUP_EMAILS)", () => {
  const closed = () => false;
  const email = "florian@example.com";

  it("refuses a new account, but only once the code is verified", async () => {
    const ctx = setup({ maySignUp: closed });
    await requestOtp(ctx.requestDeps, { email, ip: IP });
    expect(ctx.sender.sent).toHaveLength(1);

    await expect(
      verifyOtp(ctx.verifyDeps(), { email, code: "999999", ip: IP }),
    ).rejects.toMatchObject({ code: "CODE_INVALID" });
    await expect(
      verifyOtp(ctx.verifyDeps(), { email, code: "123456", ip: IP }),
    ).rejects.toMatchObject({ code: "SIGNUP_CLOSED", status: 403 });
  });

  it("checks again when the account is created", async () => {
    const ctx = setup({ maySignUp: closed });
    await expect(
      completeSignup(ctx.signupDeps(), { email, displayName: "Florian", ip: IP }),
    ).rejects.toMatchObject({ code: "SIGNUP_CLOSED" });
    expect(ctx.users.size).toBe(0);
  });

  it("never locks out an existing account", async () => {
    const user = makeUser();
    const ctx = setup({ users: [user], maySignUp: closed });
    await requestOtp(ctx.requestDeps, { email: user.email, ip: IP });
    await expect(
      verifyOtp(ctx.verifyDeps(), { email: user.email, code: "123456", ip: IP }),
    ).resolves.toMatchObject({ kind: "session" });
  });

  it("reads the list, always lets admins in and stays open when empty", () => {
    vi.stubEnv("ADMIN_EMAILS", "admin@example.com");
    vi.stubEnv("SIGNUP_EMAILS", " Ami@Example.com, ");
    expect(maySignUp("ami@example.com")).toBe(true);
    expect(maySignUp("ADMIN@example.com")).toBe(true);
    expect(maySignUp("autre@example.com")).toBe(false);
    vi.stubEnv("SIGNUP_EMAILS", "");
    expect(maySignUp("autre@example.com")).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("makeAvatarSeed", () => {
  it.each([
    ["Florian Demo", "florian@example.com", "FD"],
    ["  Chloé  R. ", "chloe@example.com", "CR"],
    ["Maxime", "maxime@example.com", "MA"],
    ["Élodie", "elodie@example.com", "EL"],
  ])("derives %s → %s", (displayName, email, expected) => {
    expect(makeAvatarSeed(displayName, email)).toBe(expected);
  });

  it("falls back to the email when the name has no usable letters", () => {
    expect(makeAvatarSeed("!!", "florian@example.com")).toBe("FL");
  });
});
