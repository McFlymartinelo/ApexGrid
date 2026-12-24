"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const POLL_MS = 4_000;

/**
 * Keeps an open page up to date: as soon as a session locks, starts or gets
 * its result, the server data is fetched again. Local state (a grid being
 * filled, the scroll position) is kept by `router.refresh()`.
 */
export function SeasonRefresh({
  seasonYear,
  version,
}: {
  seasonYear: number;
  /** Fingerprint of the data currently on screen. */
  version: string;
}) {
  const router = useRouter();

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;

    const check = async () => {
      window.clearTimeout(timer);
      // A hidden page waits: the result animation must be seen.
      if (stopped || document.hidden) return;
      try {
        const response = await fetch(`/api/seasons/${seasonYear}/version`, {
          cache: "no-store",
        });
        if (response.status === 401) return;
        if (response.ok) {
          const data = (await response.json()) as { version?: string };
          if (!stopped && data.version && data.version !== version) {
            router.refresh();
          }
        }
      } catch {
        // Offline: the next check catches up.
      }
      if (!stopped) {
        window.clearTimeout(timer);
        timer = window.setTimeout(check, POLL_MS);
      }
    };

    const onVisible = () => {
      if (!document.hidden) void check();
    };

    timer = window.setTimeout(check, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, seasonYear, version]);

  return null;
}
