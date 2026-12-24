"use client";

import { useEffect, useState } from "react";

import type { CarKey } from "@/lib/car-3d/specs";

/** Image of a car, or null while it renders and when WebGL is missing. */
export function useCarImage(
  render: (car: CarKey) => Promise<readonly string[] | null>,
  car: CarKey | null,
  accent = 0,
): string | null {
  const [result, setResult] = useState<{
    car: CarKey;
    images: readonly string[] | null;
  } | null>(null);

  useEffect(() => {
    if (!car) return;
    let active = true;
    void render(car).then((images) => {
      if (active) setResult({ car, images });
    });
    return () => {
      active = false;
    };
  }, [render, car]);

  // Never show the previous team's car while the next one renders.
  return result && result.car === car
    ? (result.images?.[accent] ?? null)
    : null;
}
