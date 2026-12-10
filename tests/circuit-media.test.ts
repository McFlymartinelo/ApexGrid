import { describe, expect, it } from "vitest";

import {
  buildCircuitMapUrl,
  circuitMediaFor,
} from "@/lib/circuit-media";
import { countryFlag } from "@/lib/country-flags";

describe("circuit media", () => {
  it("exposes the official F1 track map and facts", () => {
    expect(buildCircuitMapUrl(2026, "yas_marina")).toBe(
      "https://media.formula1.com/image/upload/f_auto/q_auto/common/f1/2026/track/2026trackyasmarinacircuitdetailed.webp",
    );
    expect(circuitMediaFor("monaco")).toMatchObject({
      lengthKm: "3.337",
      laps: 78,
      firstGrandPrix: 1950,
    });
    expect(circuitMediaFor("unknown")).toBeNull();
    expect(buildCircuitMapUrl(2026, null)).toBeNull();
  });

  it("maps French and English country names to flag emojis", () => {
    expect(countryFlag("Émirats arabes unis")).toBe("🇦🇪");
    expect(countryFlag("Royaume-Uni")).toBe("🇬🇧");
    expect(countryFlag("United States")).toBe("🇺🇸");
    expect(countryFlag("Inconnu")).toBe("🏁");
  });
});
