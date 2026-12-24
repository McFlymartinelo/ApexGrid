"use client";

import { useCarImage } from "@/components/ui/use-car-image";
import type { CarKey } from "@/lib/car-3d/specs";
import { CARD_SHOT, cardImages } from "@/lib/car-3d/thumbnails";

/** Decorative 3D render of a car; the space is reserved while it loads. */
export function CarThumbnail({ car }: { car: CarKey }) {
  const src = useCarImage(cardImages, car);

  return (
    <span
      aria-hidden="true"
      className="relative mx-auto mt-1 block w-full max-w-[190px]"
      style={{ aspectRatio: `${CARD_SHOT.width} / ${CARD_SHOT.height}` }}
    >
      {src && (
        // A generated data URL: next/image has nothing to optimise here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="block h-full w-full" />
      )}
    </span>
  );
}
