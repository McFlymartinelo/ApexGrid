import { describe, expect, it } from "vitest";

import { driverBio } from "@/lib/driver-bios";

describe("driverBio", () => {
  it("returns an editorial text for the current grid", () => {
    expect(driverBio("hamilton")).toContain("104");
    expect(driverBio("max_verstappen")).toContain("19 victoires");
    expect(driverBio("alonso")).toContain("2005-2006");
  });

  it("returns null for an unknown or missing driver", () => {
    expect(driverBio("jos_verstappen")).toBeNull();
    expect(driverBio(null)).toBeNull();
  });
});
