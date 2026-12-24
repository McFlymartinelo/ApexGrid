"use client";

import { useEffect, useState } from "react";

import type { CarKey } from "@/lib/car-3d/specs";
import {
  carThumbnail,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
} from "@/lib/car-3d/thumbnails";

/** Decorative 3D render of a car; the space is reserved while it loads. */
export function CarThumbnail({ car }: { car: CarKey }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void carThumbnail(car).then((image) => {
      if (active) setSrc(image);
    });
    return () => {
      active = false;
    };
  }, [car]);

  return (
    <span
      aria-hidden="true"
      className="relative mx-auto mt-1 block w-full max-w-[190px]"
      style={{ aspectRatio: `${THUMBNAIL_WIDTH} / ${THUMBNAIL_HEIGHT}` }}
    >
      {src && (
        // A generated data URL: next/image has nothing to optimise here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="block h-full w-full" />
      )}
    </span>
  );
}
