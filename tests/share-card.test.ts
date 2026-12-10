import { describe, expect, it } from "vitest";

import {
  parseShareCardFormat,
  shareCardDimensions,
} from "@/lib/share-card";

describe("share card format (§3.5)", () => {
  it("defaults to portrait", () => {
    expect(parseShareCardFormat(null)).toBe("portrait");
    expect(parseShareCardFormat(undefined)).toBe("portrait");
    expect(parseShareCardFormat("nonsense")).toBe("portrait");
  });

  it("accepts square", () => {
    expect(parseShareCardFormat("square")).toBe("square");
  });

  it("uses the two frozen dimensions", () => {
    expect(shareCardDimensions("portrait")).toEqual({
      width: 1080,
      height: 1350,
    });
    expect(shareCardDimensions("square")).toEqual({
      width: 1080,
      height: 1080,
    });
  });
});
