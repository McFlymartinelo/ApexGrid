import { describe, expect, it } from "vitest";

import {
  generateInviteCode,
  INVITE_CODE_LENGTH,
  isValidInviteCode,
  normalizeInviteCode,
} from "@/lib/invite-code";

describe("invite codes (§3, §7)", () => {
  it("generates 8 unambiguous alphanumeric characters", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = generateInviteCode();
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      expect(code).toMatch(/^[A-Z0-9]{8}$/);
      expect(code).not.toMatch(/[IO01]/);
      expect(isValidInviteCode(code)).toBe(true);
    }
  });

  it("normalizes spaces, dashes and case", () => {
    expect(normalizeInviteCode(" trp2-6f1a ")).toBe("TRP26F1A");
    expect(normalizeInviteCode("trp 26 f1a")).toBe("TRP26F1A");
    expect(normalizeInviteCode("TRP26F1A")).toBe("TRP26F1A");
  });

  it("validates exactly 8 A-Z0-9 characters", () => {
    expect(isValidInviteCode("ABCD1234")).toBe(true);
    expect(isValidInviteCode("TRP26F1A")).toBe(true);
    expect(isValidInviteCode("ABCD123")).toBe(false);
    expect(isValidInviteCode("ABCD12345")).toBe(false);
    expect(isValidInviteCode("abcd1234")).toBe(false);
    expect(isValidInviteCode("ABCD-123")).toBe(false);
  });
});
