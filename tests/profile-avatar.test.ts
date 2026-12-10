import { describe, expect, it } from "vitest";

import {
  AVATAR_MAX_BYTES,
  avatarGradient,
  checkAvatarUpload,
} from "../src/lib/profile-avatar";

const jpeg = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
};

describe("avatar upload check", () => {
  it("accepts a small JPEG", () => {
    expect(checkAvatarUpload(jpeg(2000))).toEqual({ ok: true });
  });

  it("rejects empty, oversized and non-JPEG payloads", () => {
    expect(checkAvatarUpload(new Uint8Array(0))).toEqual({ ok: false, error: "EMPTY" });
    expect(checkAvatarUpload(jpeg(AVATAR_MAX_BYTES + 1))).toEqual({
      ok: false,
      error: "TOO_LARGE",
    });
    expect(checkAvatarUpload(new TextEncoder().encode("<svg onload=alert(1)>"))).toEqual({
      ok: false,
      error: "NOT_JPEG",
    });
  });
});

describe("avatar gradient", () => {
  it("falls back to the default preset for unknown keys", () => {
    expect(avatarGradient("inconnu")).toBe(avatarGradient(null));
    expect(avatarGradient("bleu")).not.toBe(avatarGradient(null));
  });
});
