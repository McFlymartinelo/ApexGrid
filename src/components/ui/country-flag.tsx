"use client";

import { useState } from "react";

/**
 * Local SVG flag. Regional-indicator emoji (🇳🇱) render as "NL" on Windows,
 * so the app ships the flags it needs in `public/flags` instead.
 */
export function CountryFlag({
  iso,
  label,
  size = 18,
  className = "",
}: {
  /** ISO 3166-1 alpha-2 code, e.g. "NL". */
  iso: string | null;
  /** French country label, used for alt/title. */
  label?: string | null;
  /** Width in pixels; height follows the 3:2 ratio. */
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!iso) return null;

  const height = Math.max(9, Math.round(size * 0.7));
  const code = iso.toUpperCase();

  if (failed) {
    return (
      <span
        aria-label={label ?? code}
        title={label ?? code}
        className={`inline-grid shrink-0 place-items-center rounded-[2px] border border-white/20 bg-surfaceAlt font-mono font-bold text-textMuted ${className}`}
        style={{ width: size, height, fontSize: Math.max(7, Math.round(size * 0.36)) }}
      >
        {code}
      </span>
    );
  }

  return (
    <img
      src={`/flags/${iso.toLowerCase()}.svg`}
      alt={label ?? code}
      title={label ?? code}
      width={size}
      height={height}
      draggable={false}
      onError={() => setFailed(true)}
      className={`inline-block shrink-0 rounded-[2px] object-cover ring-1 ring-white/15 ${className}`}
      style={{ width: size, height }}
    />
  );
}
