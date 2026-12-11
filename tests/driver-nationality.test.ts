import { describe, expect, it } from "vitest";

import {
  driverNationalityFlag,
  driverNationalityIso,
  driverNationalityLabel,
} from "@/lib/driver-nationality";

describe("driverNationality", () => {
  it("maps Jolpica demonyms to French labels and flags", () => {
    expect(driverNationalityLabel("Dutch")).toBe("Pays-Bas");
    expect(driverNationalityIso("Dutch")).toBe("NL");
    expect(driverNationalityFlag("Dutch")).toBe("🇳🇱");

    expect(driverNationalityLabel("Monegasque")).toBe("Monaco");
    expect(driverNationalityLabel("New Zealander")).toBe("Nouvelle-Zélande");
  });

  it("accepts accented/case variants", () => {
    expect(driverNationalityLabel("monegasque")).toBe("Monaco");
    expect(driverNationalityLabel("BRITISH")).toBe("Royaume-Uni");
  });

  it("falls back safely for unknown or missing nationalities", () => {
    expect(driverNationalityLabel("Martian")).toBe("Martian");
    expect(driverNationalityFlag("Martian")).toBeNull();
    expect(driverNationalityIso("Martian")).toBeNull();
    expect(driverNationalityLabel(null)).toBeNull();
    expect(driverNationalityFlag(undefined)).toBeNull();
  });
});
