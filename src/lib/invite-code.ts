import { randomInt } from "node:crypto";

export const INVITE_CODE_LENGTH = 8;

/**
 * Unambiguous alphabet (no I, O, 0, 1): easier to read aloud in a group chat.
 * It remains a subset of the `[A-Z0-9]{8}` database constraint.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateInviteCode(): string {
  let code = "";
  for (let index = 0; index < INVITE_CODE_LENGTH; index += 1) {
    code += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return code;
}

/** " trp2-6f1a " → "TRP26F1A". */
export function normalizeInviteCode(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function isValidInviteCode(value: string): boolean {
  return new RegExp(`^[A-Z0-9]{${INVITE_CODE_LENGTH}}$`).test(value);
}
