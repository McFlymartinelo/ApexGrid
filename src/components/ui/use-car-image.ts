"use client";

import { useEffect, useState } from "react";

import type { CarKey } from "@/lib/car-3d/specs";
import type { CarImages } from "@/lib/car-3d/thumbnails";

/** Image of a car, or null while it renders and when WebGL is missing. */
export function useCarImage(
  render: CarImages,
  car: CarKey | null,
  accent = 0,
  raceNumber: number | null = null,
): string | null {
  const [result, setResult] = useState<{
    car: CarKey;
    raceNumber: number | null;
    images: readonly string[] | null;
  } | null>(null);

  useEffect(() => {
    if (!car) return;
    let active = true;
    void render(car, raceNumber).then((images) => {
      if (active) setResult({ car, raceNumber, images });
    });
    return () => {
      active = false;
    };
  }, [render, car, raceNumber]);

  // Never show the previous team's car while the next one renders.
  return result && result.car === car && result.raceNumber === raceNumber
    ? (result.images?.[accent] ?? null)
    : null;
}
