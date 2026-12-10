"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Round driver portrait with a team-coloured ring. Falls back to the
 * three-letter code when OpenF1 has no headshot (rookies) or the CDN fails.
 */
export function DriverAvatar({
  code,
  headshotUrl,
  teamColorHex,
  size = 32,
  className = "",
}: {
  code: string;
  headshotUrl: string | null;
  teamColorHex: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!headshotUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-full border bg-surface font-mono font-extrabold text-textMain ${className}`}
        style={{
          width: size,
          height: size,
          borderColor: teamColorHex,
          fontSize: Math.max(9, Math.round(size * 0.32)),
        }}
      >
        {code}
      </span>
    );
  }

  return (
    <Image
      src={headshotUrl}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-full border bg-surface object-cover ${className}`}
      style={{ borderColor: teamColorHex }}
    />
  );
}
