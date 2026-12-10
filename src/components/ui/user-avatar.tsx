"use client";

import { useState } from "react";

import { avatarGradient } from "@/lib/profile-avatar";

/**
 * Player avatar: custom photo when `version` is set, otherwise initials on the
 * chosen colour preset. Falls back to initials if the image fails to load.
 */
export function UserAvatar({
  userId,
  seed,
  color = null,
  version = null,
  size = 32,
  className = "",
}: {
  userId: string;
  seed: string;
  color?: string | null;
  version?: number | null;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };

  if (version && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/avatar/${userId}?v=${version}`}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className={`shrink-0 rounded-full object-cover ${className}`}
        style={style}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-extrabold text-white ${className}`}
      style={{
        ...style,
        background: avatarGradient(color),
        fontSize: Math.max(10, Math.round(size * 0.34)),
      }}
    >
      {seed.slice(0, 2).toUpperCase()}
    </span>
  );
}
