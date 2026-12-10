import { describe, expect, it } from "vitest";

import { buildAdminResultDrivers } from "@/lib/admin-drivers";
import type { WeekendDriver } from "@/lib/weekend-types";

function driver(
  externalId: string,
  code: string,
  isActive = true,
): WeekendDriver {
  return {
    id: `db-${externalId}`,
    externalId,
    code,
    number: null,
    fullName: externalId,
    teamName: "Équipe",
    teamColorHex: "#94A3B8",
    headshotUrl: null,
    isActive,
  };
}

describe("buildAdminResultDrivers", () => {
  it("keeps active season drivers only when nothing is referenced", () => {
    const drivers = [
      driver("norris", "NOR"),
      driver("doohan", "DOO", false),
      driver("piastri", "PIA"),
    ];

    expect(buildAdminResultDrivers(drivers).map((d) => d.code)).toEqual([
      "NOR",
      "PIA",
    ]);
  });

  it("re-adds an inactive driver referenced by the stored result", () => {
    const drivers = [
      driver("norris", "NOR"),
      driver("max_verstappen", "VER", false),
    ];

    expect(
      buildAdminResultDrivers(drivers, ["max_verstappen"]).map(
        (d) => d.externalId,
      ),
    ).toEqual(["norris", "max_verstappen"]);
  });

  it("ignores referenced ids that do not exist in the season", () => {
    const drivers = [driver("norris", "NOR")];

    expect(
      buildAdminResultDrivers(drivers, ["ghost", null, undefined]).map(
        (d) => d.externalId,
      ),
    ).toEqual(["norris"]);
  });

  it("never returns a driver twice", () => {
    const drivers = [driver("norris", "NOR"), driver("max_verstappen", "VER")];

    expect(
      buildAdminResultDrivers(drivers, ["max_verstappen", "max_verstappen"]),
    ).toHaveLength(2);
  });
});
