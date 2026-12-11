import { describe, expect, it } from "vitest";

import { constructorBio } from "@/lib/constructor-bios";

describe("constructorBio", () => {
  it("returns an editorial text for the current constructors", () => {
    expect(constructorBio("ferrari")).toContain("Maranello");
    expect(constructorBio("audi")).toContain("Sauber");
    expect(constructorBio("cadillac")).toContain("2026");
  });

  it("follows the Toro Rosso → AlphaTauri → RB lineage", () => {
    expect(constructorBio("rb")).toBe(constructorBio("toro_rosso"));
    expect(constructorBio("alphatauri")).toBe(constructorBio("racing_bulls"));
  });

  it("returns null for an unknown or missing constructor", () => {
    expect(constructorBio("jordan")).toBeNull();
    expect(constructorBio(null)).toBeNull();
  });
});
