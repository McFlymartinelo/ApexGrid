import { describe, expect, it } from "vitest";

import {
  clearSessionCookieOptions,
  createSessionToken,
  createSignupTicket,
  sessionCookieOptions,
  verifySessionToken,
  verifySignupTicket,
} from "@/lib/auth/session";

const SECRET = "session-secret-0123456789-abcdefghijklmnop";
const NOW = new Date("2026-01-01T10:00:00.000Z");

describe("session token (§5)", () => {
  it("round-trips the user id", async () => {
    const token = await createSessionToken({
      userId: "user-123",
      secret: SECRET,
      now: NOW,
    });
    await expect(verifySessionToken(token, SECRET, NOW)).resolves.toEqual({
      userId: "user-123",
    });
  });

  it("stays valid just before 30 days and expires exactly at 30 days", async () => {
    const token = await createSessionToken({
      userId: "user-123",
      secret: SECRET,
      now: NOW,
    });

    const almost = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000 - 1000);
    const exactly = new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000);

    await expect(verifySessionToken(token, SECRET, almost)).resolves.toEqual({
      userId: "user-123",
    });
    await expect(verifySessionToken(token, SECRET, exactly)).resolves.toBeNull();
  });

  it("rejects tampered tokens, wrong secrets and wrong audiences", async () => {
    const token = await createSessionToken({
      userId: "user-123",
      secret: SECRET,
      now: NOW,
    });
    const tampered = `${token.slice(0, -2)}xx`;

    await expect(verifySessionToken(tampered, SECRET, NOW)).resolves.toBeNull();
    await expect(
      verifySessionToken(token, `${SECRET}-other`, NOW),
    ).resolves.toBeNull();

    const signupTicket = await createSignupTicket({
      email: "florian@example.com",
      secret: SECRET,
      now: NOW,
    });
    await expect(
      verifySessionToken(signupTicket, SECRET, NOW),
    ).resolves.toBeNull();
  });

  it("rejects a session token used as a signup ticket", async () => {
    const session = await createSessionToken({
      userId: "user-123",
      secret: SECRET,
      now: NOW,
    });
    await expect(
      verifySignupTicket(session, SECRET, NOW),
    ).resolves.toBeNull();
  });

  it("requires a secret of at least 32 bytes", async () => {
    await expect(
      createSessionToken({ userId: "user-123", secret: "short", now: NOW }),
    ).rejects.toThrow(/32 bytes/);
    await expect(
      verifySessionToken("dummy.token.value", "short", NOW),
    ).rejects.toThrow(/32 bytes/);
  });
});

describe("signup ticket", () => {
  it("round-trips the email and expires after 10 minutes", async () => {
    const ticket = await createSignupTicket({
      email: "florian@example.com",
      secret: SECRET,
      now: NOW,
    });

    await expect(verifySignupTicket(ticket, SECRET, NOW)).resolves.toEqual({
      email: "florian@example.com",
    });
    await expect(
      verifySignupTicket(ticket, SECRET, new Date(NOW.getTime() + 600_000)),
    ).resolves.toBeNull();
  });
});

describe("session cookie options (§5)", () => {
  it("is HttpOnly, SameSite=Lax, 30 days and Secure over HTTPS", () => {
    expect(sessionCookieOptions("https://apexgrid.example")).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
  });

  it("stays usable on local HTTP development", () => {
    expect(sessionCookieOptions("http://localhost:3000").secure).toBe(false);
    expect(sessionCookieOptions("not a url").secure).toBe(false);
  });

  it("clears with maxAge 0", () => {
    expect(clearSessionCookieOptions("https://apexgrid.example").maxAge).toBe(0);
    expect(clearSessionCookieOptions("https://apexgrid.example").httpOnly).toBe(
      true,
    );
  });
});
