"use client";

import { Flag } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { buildCircuitMapUrl } from "@/lib/circuit-media";

/**
 * Official F1 circuit map. The source has a black background, so
 * `mix-blend-screen` lets the track glow over the app's dark surface.
 * Overlay it inside a `relative` container.
 */
export function CircuitMap({
  circuitId,
  seasonYear,
  className = "",
}: {
  circuitId: string | null;
  seasonYear: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const src = buildCircuitMapUrl(seasonYear, circuitId);

  if (!src || failed) {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <Flag className="h-10 w-10 text-textMuted/30" aria-hidden="true" />
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt=""
      aria-hidden="true"
      fill
      sizes="(max-width: 640px) 100vw, 640px"
      onError={() => setFailed(true)}
      className={`object-contain mix-blend-screen ${className}`}
    />
  );
}
