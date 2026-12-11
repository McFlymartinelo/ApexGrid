"use client";

import { useCallback, useRef, useState } from "react";

import type { SeasonSummary } from "@/lib/season-summary";

/**
 * Loads (and caches) the Jolpica summary of a season when its sheet is opened.
 * Shared by the driver and constructor sheets so a season is only fetched once
 * per panel session.
 */
export function useSeasonSummary() {
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [summaries, setSummaries] = useState<Record<number, SeasonSummary>>(
    {},
  );
  const [errors, setErrors] = useState<Record<number, string | undefined>>({});
  const [loading, setLoading] = useState<Record<number, boolean>>({});
  const summariesRef = useRef(summaries);
  const requested = useRef(new Set<number>());

  const open = useCallback((year: number) => {
    setSelectedYear(year);
    if (summariesRef.current[year] || requested.current.has(year)) return;

    requested.current.add(year);
    setLoading((current) => ({ ...current, [year]: true }));

    // Bumped when the summary payload or its images change so browsers do not
    // reuse a season cached under the previous shape.
    fetch(`/api/seasons/${year}/summary?v=4`)
      .then(async (response) => {
        if (!response.ok) throw new Error("SEASON_UNAVAILABLE");
        return (await response.json()) as SeasonSummary & { error?: string };
      })
      .then((payload) => {
        if (!payload.drivers) throw new Error("SEASON_UNAVAILABLE");
        setSummaries((current) => {
          const next = { ...current, [year]: payload };
          summariesRef.current = next;
          return next;
        });
        setErrors((current) => ({ ...current, [year]: undefined }));
      })
      .catch(() => {
        requested.current.delete(year);
        setErrors((current) => ({
          ...current,
          [year]: "Fiche saison indisponible pour le moment.",
        }));
      })
      .finally(() => {
        setLoading((current) => ({ ...current, [year]: false }));
      });
  }, []);

  const close = useCallback(() => setSelectedYear(null), []);

  return {
    selectedYear,
    open,
    close,
    summary:
      selectedYear !== null ? summaries[selectedYear] : undefined,
    loading:
      selectedYear !== null ? Boolean(loading[selectedYear]) : false,
    error: selectedYear !== null ? errors[selectedYear] : undefined,
  };
}
