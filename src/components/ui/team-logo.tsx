"use client";

import Image from "next/image";
import { useState } from "react";

import { buildTeamLogoUrl } from "@/lib/team-media";

/** `#RRGGBB` → `rgba()`, with a neutral fallback for unexpected values. */
function rgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) {
    return `rgba(148, 163, 184, ${alpha})`;
  }
  const value = Number.parseInt(clean, 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/**
 * Official white constructor logo, set on a tile tinted with the team livery
 * colour so every constructor reads instantly in the dark UI. Falls back to a
 * team-coloured initials badge when the season/team has no F1 media asset.
 */
export function TeamLogo({
  teamName,
  seasonYear,
  teamColorHex,
  size = 28,
  className = "",
  src,
  light = false,
}: {
  teamName: string;
  seasonYear: number;
  teamColorHex: string;
  size?: number;
  className?: string;
  /** Explicit logo URL (e.g. a Wikimedia historical logo). */
  src?: string | null;
  /** Light tile for dark/coloured historical logos. */
  light?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const url = src === undefined ? buildTeamLogoUrl(seasonYear, teamName) : src;

  const padding = Math.max(2, Math.round(size * (light ? 0.09 : 0.12)));
  const width = Math.round(size * (light ? 2.5 : 1.55));
  const tileClassName = `grid shrink-0 place-items-center border ${className}`;
  const tileStyle = light
    ? {
        width,
        height: size,
        borderRadius: Math.round(size * 0.3),
        borderColor: rgba(teamColorHex, 0.8),
        backgroundColor: "#F8FAFC",
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.6), 0 0 14px ${rgba(
          teamColorHex,
          0.18,
        )}`,
        padding,
      }
    : {
        width,
        height: size,
        borderRadius: Math.round(size * 0.3),
        borderColor: rgba(teamColorHex, 0.7),
        backgroundImage: `linear-gradient(145deg, ${rgba(
          teamColorHex,
          0.45,
        )}, ${rgba(teamColorHex, 0.12)})`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.06), 0 0 14px ${rgba(
          teamColorHex,
          0.12,
        )}`,
        padding,
      };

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
        className={`${tileClassName} font-mono font-extrabold ${
          light ? "text-neutral-800" : "text-textMain"
        }`}
        style={{ ...tileStyle, fontSize: Math.max(8, Math.round(size * 0.3)) }}
      >
        {initials}
      </span>
    );
  }

  return (
    <span aria-hidden="true" className={tileClassName} style={tileStyle}>
      <Image
        src={url}
        alt=""
        width={96}
        height={48}
        onError={() => setFailed(true)}
        className="object-contain"
        style={{
          height: size - padding * 2,
          width: "auto",
          maxWidth: "100%",
        }}
      />
    </span>
  );
}
