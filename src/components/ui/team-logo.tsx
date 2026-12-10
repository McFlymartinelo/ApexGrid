"use client";

import Image from "next/image";
import { useState } from "react";

import { buildTeamLogoUrl } from "@/lib/team-media";

/**
 * Official white constructor logo. Falls back to a team-coloured initials
 * badge when the season/team has no F1 media asset.
 */
export function TeamLogo({
  teamName,
  seasonYear,
  teamColorHex,
  size = 28,
  className = "",
}: {
  teamName: string;
  seasonYear: number;
  teamColorHex: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = buildTeamLogoUrl(seasonYear, teamName);

  if (!url || failed) {
    const initials = teamName
      .split(/\s+/)
      .map((word) => word[0])
      .join("")
      .slice(0, 3)
      .toUpperCase();
    return (
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-md border bg-surface font-mono font-extrabold text-textMain ${className}`}
        style={{
          width: Math.round(size * 1.45),
          height: size,
          borderColor: teamColorHex,
          fontSize: Math.max(8, Math.round(size * 0.3)),
        }}
      >
        {initials}
      </span>
    );
  }

  return (
    <Image
      src={url}
      alt=""
      aria-hidden="true"
      width={96}
      height={48}
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain ${className}`}
      style={{ height: size, width: "auto", maxWidth: Math.round(size * 1.8) }}
    />
  );
}
