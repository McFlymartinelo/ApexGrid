import { describe, expect, it } from "vitest";

import {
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
});
