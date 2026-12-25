"use client";

import { useCarImage } from "@/components/ui/use-car-image";
import type { CarKey } from "@/lib/car-3d/specs";
import { GRID_SHOT, gridImages } from "@/lib/car-3d/thumbnails";

const HULL =
  "M94 20Q100 8 106 20L111 90L119 150L122 200L140 206Q154 212 155 232L154 290Q150 340 117 392L109 418H91L83 392Q50 340 46 290L45 232Q46 212 60 206L78 200L81 150L89 90Z";

const WHEELS = [
  { x: 6, y: 76, width: 35, height: 66 },
  { x: 159, y: 76, width: 35, height: 66 },
  { x: 2, y: 346, width: 42, height: 72 },
  { x: 156, y: 346, width: 42, height: 72 },
] as const;

/**
 * Top view of a car. The outline stands for an empty place, and replaces the
 * 3D render while it loads, without WebGL, or for a season without models.
 */
export function GridCar({
  car,
  accent = 0,
  color,
  raceNumber = null,
}: {
  car: CarKey | null;
  /** 0 or 1: tells the two cars of a team apart. */
  accent?: number;
  /** Team colour; omitted for an empty place. */
  color?: string;
  /** Painted on the car. */
  raceNumber?: number | null;
}) {
  const src = useCarImage(gridImages, car, accent, raceNumber);

  return (
    <span
      aria-hidden="true"
      className="block shrink-0"
      style={{
        width: GRID_SHOT.width,
        height: GRID_SHOT.height,
        // Lights the ground so the black tyres stand out.
        backgroundImage: src
          ? "radial-gradient(closest-side, rgba(148, 163, 184, 0.45) 55%, transparent)"
          : undefined,
      }}
    >
      {src ? (
        // A generated data URL: next/image has nothing to optimise here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="block h-full w-full brightness-125" />
      ) : (
        <svg
          viewBox="0 0 200 480"
          className="h-full w-full"
          fill="none"
          stroke={color ?? "currentColor"}
          strokeWidth={color ? 5 : 4}
          strokeDasharray={color ? undefined : "11 8"}
        >
          <path d={HULL} />
          <path d="M14 44Q56 20 94 22M106 22Q144 20 186 44V74M14 44V74" />
          {WHEELS.map((wheel) => (
            <rect key={`${wheel.x}-${wheel.y}`} {...wheel} rx="10" />
          ))}
          <rect x="34" y="432" width="132" height="31" rx="3" />
        </svg>
      )}
    </span>
  );
}
