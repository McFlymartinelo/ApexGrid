import { describe, expect, it } from "vitest";

import {
  canonicalDriverId,
  canonicalDriverIdFromFullName,
} from "@/lib/driver-identity";

describe("canonicalDriverId", () => {
  it("maps the legacy Max Verstappen id to the Ergast/Jolpica canonical one", () => {
    expect(
      canonicalDriverId("verstappen", {
        givenName: "Max",
        familyName: "Verstappen",
      }),
    ).toBe("max_verstappen");
    expect(
      canonicalDriverIdFromFullName("verstappen", "Max Verstappen"),
    ).toBe("max_verstappen");
  });

  it("leaves Jos Verstappen untouched", () => {
    expect(
      canonicalDriverId("verstappen", {
        givenName: "Jos",
        familyName: "Verstappen",
      }),
    ).toBe("verstappen");
  });

  it("does not guess without a matching name", () => {
    expect(canonicalDriverId("verstappen")).toBe("verstappen");
    expect(
      canonicalDriverId("verstappen", {
        givenName: "Max",
        familyName: "Other",
      }),
    ).toBe("verstappen");
  });

  it("keeps already canonical ids stable", () => {
    expect(
      canonicalDriverId("max_verstappen", {
        givenName: "Max",
        familyName: "Verstappen",
      }),
    ).toBe("max_verstappen");
  });
});
