import { describe, expect, it } from "vitest";

import {
  constructorIdForTeamName,
  constructorLineage,
  constructorMeta,
  localizeCountry,
  localizeRaceName,
  timezoneForCircuit,
} from "@/lib/f1-metadata";

describe("localizeRaceName", () => {
  it("translates the 2026 calendar names to French", () => {
    expect(localizeRaceName("Italian Grand Prix")).toBe(
      "Grand Prix d'Italie",
    );
    expect(localizeRaceName("Dutch Grand Prix")).toBe(
      "Grand Prix des Pays-Bas",
    );
    expect(localizeRaceName("Bahrain Grand Prix in Malaysia")).toBe(
      "Grand Prix de Malaisie",
    );
  });

  it("keeps an unknown future race name unchanged", () => {
    expect(localizeRaceName("Madrid Grand Prix")).toBe("Madrid Grand Prix");
  });
});

describe("localizeCountry", () => {
  it("translates the countries returned by Jolpica", () => {
    expect(localizeCountry("Italy")).toBe("Italie");
    expect(localizeCountry("Netherlands")).toBe("Pays-Bas");
    expect(localizeCountry("UAE")).toBe("Émirats arabes unis");
  });

  it("keeps an unknown country unchanged", () => {
    expect(localizeCountry("Atlantis")).toBe("Atlantis");
  });
});

describe("timezoneForCircuit", () => {
  it("maps circuits and falls back to the country", () => {
    expect(timezoneForCircuit("spa", "Belgium")).toBe("Europe/Brussels");
    expect(timezoneForCircuit("unknown_circuit", "Italy")).toBe("Europe/Rome");
    expect(timezoneForCircuit("unknown_circuit", "Malaysia")).toBe(
      "Asia/Kuala_Lumpur",
    );
    expect(timezoneForCircuit("unknown_circuit", undefined)).toBe("UTC");
  });
});

describe("constructorMeta", () => {
  it("maps known constructors and falls back to a neutral colour", () => {
    expect(constructorMeta("ferrari", "Ferrari")).toEqual({
      name: "Ferrari",
      color: "#E8002D",
    });
    expect(constructorMeta(undefined, "Indépendant")).toEqual({
      name: "Indépendant",
      color: "#94A3B8",
    });
  });

  it("keeps historical liveries for renamed teams", () => {
    expect(constructorMeta("renault", "Renault")).toEqual({
      name: "Renault",
      color: "#FFD800",
    });
    expect(constructorMeta("toro_rosso", "Toro Rosso").name).toBe(
      "Toro Rosso",
    );
    expect(constructorMeta("rb", "RB").name).toBe("Racing Bulls");
  });
});

describe("constructorIdForTeamName", () => {
  it("resolves the normalised names stored in constructor standings", () => {
    expect(constructorIdForTeamName("Racing Bulls")).toBe("rb");
    expect(constructorIdForTeamName("Red Bull Racing")).toBe("red_bull");
    expect(constructorIdForTeamName("Aston Martin")).toBe("aston_martin");
    expect(constructorIdForTeamName("Audi")).toBe("audi");
  });

  it("returns null for an unknown or empty name", () => {
    expect(constructorIdForTeamName("Écurie inconnue")).toBeNull();
    expect(constructorIdForTeamName(null)).toBeNull();
  });
});

describe("constructorLineage", () => {
  it("follows a renamed team through its historical ids", () => {
    expect(
      constructorLineage("rb").map((entry) => entry.constructorId),
    ).toEqual(["toro_rosso", "alphatauri", "rb"]);
    expect(
      constructorLineage("racing_bulls").map((entry) => entry.constructorId),
    ).toEqual(["toro_rosso", "alphatauri", "rb"]);
    expect(
      constructorLineage("audi").map((entry) => entry.constructorId),
    ).toEqual(["sauber", "bmw_sauber", "alfa", "audi"]);
  });

  it("falls back to the constructor itself", () => {
    expect(constructorLineage("jordan")).toEqual([
      { constructorId: "jordan", fromYear: 1950 },
    ]);
  });
});
