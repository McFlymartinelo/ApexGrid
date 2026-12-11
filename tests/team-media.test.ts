import { describe, expect, it } from "vitest";

import {
  buildTeamLogoUrl,
  historicalTeamLogoUrl,
  teamMediaSlug,
} from "@/lib/team-media";

describe("teamMediaSlug", () => {
  it("maps current and historical team names to F1 media slugs", () => {
    expect(teamMediaSlug("Racing Bulls")).toBe("racingbulls");
    expect(teamMediaSlug("RB F1 Team")).toBe("racingbulls");
    expect(teamMediaSlug("Écurie inconnue")).toBeNull();
  });
});

describe("team logos", () => {
  it("builds the current white logo URL", () => {
    expect(buildTeamLogoUrl(2026, "Mercedes")).toBe(
      "https://media.formula1.com/image/upload/c_fit,h_64/q_auto/common/f1/2026/mercedes/2026mercedeslogowhite.webp",
    );
  });

  it("returns free-licensed logos for defunct teams", () => {
    expect(historicalTeamLogoUrl("Renault")).toContain("Renault_Sport_F1");
    expect(historicalTeamLogoUrl("Brawn GP")).toContain("Brawn_GP_logo");
    expect(historicalTeamLogoUrl("bmw sauber")).toContain("BMW_Sauber_Logo");
    expect(historicalTeamLogoUrl("Ferrari")).toBeNull();
  });
});
