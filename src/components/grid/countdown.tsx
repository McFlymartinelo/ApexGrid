"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function format(remainingMs: number): string {
  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = String(Math.floor((totalSeconds % 86400) / 3600)).padStart(
    2,
    "0",
  );
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(
    2,
    "0",
  );
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  if (days > 0) return `${days}j ${hours}h`;
  return `${hours}h ${minutes}m ${seconds}s`;
}

/**
 * Live countdown to the lock. When it crosses zero, the server data is
 * refreshed once so the effective status becomes LOCKED without a reload.
 */
export function Countdown({
  targetIso,
  className,
}: {
  targetIso: string;
  className?: string;
}) {
  const router = useRouter();
  // Null on the server and on the first client render, so the markup matches;
  // the real value is only computed after mount.
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const target = new Date(targetIso).getTime();
    let wasPositive = target - Date.now() > 0;

    const tick = () => {
      const next = Math.max(0, target - Date.now());
      setRemaining(next);

      if (wasPositive && next === 0) {
        wasPositive = false;
        router.refresh();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [targetIso, router]);

  return (
    <span className={className} aria-live="off">
      {remaining === null ? "—" : format(remaining)}
    </span>
  );
}
