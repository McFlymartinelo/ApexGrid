"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Star,
  Trophy,
  X,
} from "lucide-react";

import type { DriverStandingView } from "@/lib/calendar-types";
import { driverBio } from "@/lib/driver-bios";
import {
  driverNationalityIso,
  driverNationalityLabel,
} from "@/lib/driver-nationality";

import { CountryFlag } from "@/components/ui/country-flag";
import { DriverAvatar } from "@/components/ui/driver-avatar";

import { DriverCompare } from "./driver-compare";
import { DriverHistoryChart } from "./driver-history-chart";
import type {
  CompareDriverStat,
  DriverCareer,
  DriverSeasonRow,
} from "./driver-types";
import { SeasonDetail, type SeasonFocus } from "./season-detail";
import { useSeasonSummary } from "./use-season-summary";

type HistoryResponse = {
  seasons?: DriverSeasonRow[];
  partial?: boolean;
  error?: string;
};

type Mode = "cards" | "list";

/**
 * Two deterministic waves: a fast inner burst plus a slower outer shower.
 * The champion's team colour is mixed into the outer wave.
 */
function buildChampionConfetti(teamColor: string) {
  return Array.from({ length: 32 }, (_, index) => {
    const inner = index < 12;
    const angle = ((index * 137.508) % 360) * (Math.PI / 180);
    const distance = inner ? 58 + (index % 4) * 14 : 96 + (index % 6) * 15;
    const palette = inner
      ? ["#FBBF24", "#FDE68A", "#FFFFFF"]
      : ["#FBBF24", "#FFFFFF", teamColor, "#FF4438", "#FDE68A"];
    const shape =
      index % 7 === 0
        ? "h-3 w-3 rounded-[2px] rotate-45"
        : index % 5 === 0
          ? "h-2.5 w-2.5 rounded-full"
          : index % 3 === 0
            ? "h-4 w-1.5 rounded-sm"
            : "h-3 w-1.5 rounded-sm";

    return {
      dx: `${Math.round(Math.cos(angle) * distance)}px`,
      dy: `${Math.round(Math.sin(angle) * distance - (inner ? 16 : 6))}px`,
      rot: `${(index * 53) % 360}deg`,
      color: palette[index % palette.length]!,
      shape,
      delay: inner
        ? `${(index % 3) * 18}ms`
        : `${90 + (index % 5) * 30}ms`,
      duration: inner
        ? `${860 + (index % 3) * 70}ms`
        : `${1250 + (index % 4) * 100}ms`,
    };
  });
}

type ConfettiStyle = CSSProperties & {
  "--dx": string;
  "--dy": string;
  "--rot": string;
};

function ChampionConfetti({
  teamColor,
  origin,
}: {
  teamColor: string;
  origin: { x: number; y: number };
}) {
  const pieces = buildChampionConfetti(teamColor);
  return (
    <span
      className="absolute h-0 w-0"
      style={{ left: origin.x, top: origin.y }}
      aria-hidden="true"
    >
      {pieces.map((piece, index) => {
        const angle = ((index * 137.508) % 360) * (Math.PI / 180);
        return (
          <span
            key={index}
            className={`champion-confetti absolute left-0 top-0 ${piece.shape}`}
            style={
              {
                marginLeft: Math.round(Math.cos(angle) * 42),
                marginTop: Math.round(Math.sin(angle) * 42),
                "--dx": piece.dx,
                "--dy": piece.dy,
                "--rot": piece.rot,
                backgroundColor: piece.color,
                animationDelay: piece.delay,
                animationDuration: piece.duration,
              } as ConfettiStyle
            }
          />
        );
      })}
    </span>
  );
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatPoints(value: string): string {
  const points = Number.parseFloat(value);
  if (!Number.isFinite(points)) return value;
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(points);
}

function positionBadge(position: number): string {
  if (position === 1) return "bg-amber-300 text-black border-amber-300";
  if (position === 2) return "bg-slate-300 text-black border-slate-300";
  if (position === 3) return "bg-amber-600 text-black border-amber-500";
  return "border-borderSubtle bg-black/30 text-textMuted";
}

function driverIso(driver: DriverStandingView): string | null {
  return driverNationalityIso(driver.nationality);
}

function currentSeasonRow(
  driver: DriverStandingView,
  seasonYear: number,
): DriverSeasonRow {
  return {
    seasonYear,
    teamName: driver.teamName,
    teamColorHex: driver.teamColorHex,
    position: driver.position,
    points: driver.points,
    wins: driver.wins,
  };
}

function seasonRowsFor(
  driver: DriverStandingView,
  history: DriverSeasonRow[] | undefined,
  seasonYear: number,
): DriverSeasonRow[] {
  const base = history ?? [];
  const current = currentSeasonRow(driver, seasonYear);
  const merged = base.some((row) => row.seasonYear === seasonYear)
    ? base
    : [current, ...base];
  return [...merged].sort((a, b) => b.seasonYear - a.seasonYear);
}

function careerFor(
  history: DriverSeasonRow[] | undefined,
  rows: DriverSeasonRow[],
  seasonYear: number,
  seasonComplete: boolean,
): DriverCareer | null {
  if (!history) return null;
  const wins = history.reduce((sum, row) => sum + row.wins, 0);
  const titles = history.filter(
    (row) =>
      row.position === 1 &&
      (row.seasonYear !== seasonYear || seasonComplete),
  ).length;
  return { wins, titles, seasons: rows.length };
}

export function DriverCards({
  drivers,
  seasonYear,
  round,
  seasonComplete = false,
  initialDriverId = null,
  favoriteDriver = null,
}: {
  drivers: DriverStandingView[];
  seasonYear: number;
  round: number | null;
  /** True when every round of the season has been raced. */
  seasonComplete?: boolean;
  /** Deep link: `?driver=<externalId>`. */
  initialDriverId?: string | null;
  /** `users.favorite_driver`, pinned first with a star. */
  favoriteDriver?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("cards");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [histories, setHistories] = useState<
    Record<string, DriverSeasonRow[]>
  >({});
  const [historyErrors, setHistoryErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [loadingHistories, setLoadingHistories] = useState<
    Record<string, boolean>
  >({});
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const requested = useRef(new Set<string>());
  const historiesRef = useRef(histories);
  const driversRef = useRef(drivers);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    historiesRef.current = histories;
  }, [histories]);

  useEffect(() => {
    driversRef.current = drivers;
  }, [drivers]);

  const favoriteId = useMemo(
    () =>
      favoriteDriver &&
      drivers.some((driver) => driver.driverExternalId === favoriteDriver)
        ? favoriteDriver
        : null,
    [drivers, favoriteDriver],
  );

  const visible = useMemo(() => {
    const needle = normalize(query);
    return [...drivers]
      .filter((driver) => {
        if (needle.length === 0) return true;
        return normalize(
          `${driver.fullName} ${driver.code} ${driver.teamName} ${
            driverNationalityLabel(driver.nationality) ?? ""
          }`,
        ).includes(needle);
      })
      .sort((a, b) => a.position - b.position);
  }, [drivers, query]);

  /** Only a finished season has an official World Champion. */
  const championId = useMemo(
    () =>
      seasonComplete
        ? (drivers.find((driver) => driver.position === 1)?.driverExternalId ??
          null)
        : null,
    [drivers, seasonComplete],
  );

  const selected = useMemo(
    () => drivers.find((driver) => driver.driverExternalId === selectedId) ?? null,
    [drivers, selectedId],
  );
  const selectedHistory = selected
    ? histories[selected.driverExternalId]
    : undefined;
  const selectedError = selected
    ? historyErrors[selected.driverExternalId]
    : undefined;
  const selectedLoading = selected
    ? Boolean(loadingHistories[selected.driverExternalId])
    : false;

  const requestHistory = useCallback((driverId: string) => {
    if (
      !driverId ||
      historiesRef.current[driverId] ||
      requested.current.has(driverId)
    ) {
      return;
    }
    requested.current.add(driverId);
    setLoadingHistories((current) => ({ ...current, [driverId]: true }));

    fetch(`/api/drivers/${encodeURIComponent(driverId)}/seasons`)
      .then(async (response) => {
        if (!response.ok) throw new Error("HISTORY_UNAVAILABLE");
        return (await response.json()) as HistoryResponse;
      })
      .then((payload) => {
        if (!payload.seasons) throw new Error("HISTORY_UNAVAILABLE");
        setHistories((current) => {
          const next = { ...current, [driverId]: payload.seasons ?? [] };
          historiesRef.current = next;
          return next;
        });
        setHistoryErrors((current) => ({
          ...current,
          [driverId]: undefined,
        }));
      })
      .catch(() => {
        requested.current.delete(driverId);
        setHistoryErrors((current) => ({
          ...current,
          [driverId]: "Historique indisponible pour le moment.",
        }));
      })
      .finally(() => {
        setLoadingHistories((current) => ({
          ...current,
          [driverId]: false,
        }));
      });
  }, []);

  useEffect(() => {
    if (selectedId) requestHistory(selectedId);
  }, [selectedId, requestHistory]);

  const updateUrl = useCallback((driverId: string | null, how: "push" | "replace") => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (driverId) url.searchParams.set("driver", driverId);
    else url.searchParams.delete("driver");
    const next = `${url.pathname}${
      url.searchParams.toString() ? `?${url.searchParams.toString()}` : ""
    }`;
    const state = { driver: driverId };
    if (how === "push") window.history.pushState(state, "", next);
    else window.history.replaceState(state, "", next);
  }, []);

  const openDriver = useCallback(
    (driverId: string, trigger?: HTMLButtonElement | null) => {
      if (trigger) lastTriggerRef.current = trigger;
      setCompareOpen(false);
      setSelectedId(driverId);
      requestHistory(driverId);
      updateUrl(driverId, "push");
    },
    [requestHistory, updateUrl],
  );

  const closeDriver = useCallback(() => {
    setSelectedId(null);
    updateUrl(null, "replace");
    requestAnimationFrame(() => lastTriggerRef.current?.focus());
  }, [updateUrl]);

  const navigateRelative = useCallback(
    (delta: number) => {
      if (!selectedId) return;
      const list = visible.length > 0 ? visible : drivers;
      const index = list.findIndex(
        (driver) => driver.driverExternalId === selectedId,
      );
      if (index < 0) return;
      const next = list[(index + delta + list.length) % list.length]!;
      setSelectedId(next.driverExternalId);
      requestHistory(next.driverExternalId);
      updateUrl(next.driverExternalId, "replace");
    },
    [selectedId, visible, drivers, requestHistory, updateUrl],
  );

  // Deep link on first render (`?driver=`), including a server-provided id.
  useEffect(() => {
    const fromUrl =
      initialDriverId ??
      (typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("driver")
        : null);
    if (!fromUrl) return;
    if (drivers.some((driver) => driver.driverExternalId === fromUrl)) {
      setSelectedId(fromUrl);
    } else {
      updateUrl(null, "replace");
    }
  }, [initialDriverId, drivers, updateUrl]);

  // Browser back/forward closes or reopens the sheet.
  useEffect(() => {
    const handlePopState = () => {
      const id =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("driver")
          : null;
      if (
        id &&
        driversRef.current.some((driver) => driver.driverExternalId === id)
      ) {
        setSelectedId(id);
      } else {
        setSelectedId(null);
        requestAnimationFrame(() => lastTriggerRef.current?.focus());
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (!selected) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeDriver();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigateRelative(-1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        navigateRelative(1);
      }
    };
    document.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selected, closeDriver, navigateRelative]);

  useEffect(() => {
    if (!compareOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCompareOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [compareOpen]);

  const seasonRows = useMemo(
    () =>
      selected
        ? seasonRowsFor(selected, selectedHistory, seasonYear)
        : [],
    [selected, selectedHistory, seasonYear],
  );

  const career = useMemo(
    () =>
      selected
        ? careerFor(
            selectedHistory,
            seasonRows,
            seasonYear,
            seasonComplete,
          )
        : null,
    [selected, selectedHistory, seasonRows, seasonYear, seasonComplete],
  );

  const compareStats = useMemo<CompareDriverStat[]>(() => {
    return compareIds
      .map((driverId): CompareDriverStat | null => {
        const driver = drivers.find(
          (candidate) => candidate.driverExternalId === driverId,
        );
        if (!driver) return null;
        const history = histories[driverId];
        const rows = seasonRowsFor(driver, history, seasonYear);
        return {
          driver,
          rows,
          career: careerFor(history, rows, seasonYear, seasonComplete),
          loading: Boolean(loadingHistories[driverId]),
          error: historyErrors[driverId],
        };
      })
      .filter((entry): entry is CompareDriverStat => entry !== null);
  }, [
    compareIds,
    drivers,
    histories,
    loadingHistories,
    historyErrors,
    seasonYear,
    seasonComplete,
  ]);

  useEffect(() => {
    if (!compareOpen) return;
    compareIds.forEach(requestHistory);
  }, [compareOpen, compareIds, requestHistory]);

  const toggleCompareMode = () => {
    setCompareMode((current) => !current);
    setCompareIds([]);
    setCompareOpen(false);
    closeDriver();
  };

  const toggleCompare = (driverId: string) => {
    setCompareIds((current) => {
      if (current.includes(driverId)) {
        return current.filter((id) => id !== driverId);
      }
      if (current.length >= 2) return [current[1]!, driverId];
      return [...current, driverId];
    });
  };

  const handleDriverAction = (
    driver: DriverStandingView,
    trigger: HTMLButtonElement,
  ) => {
    if (compareMode) {
      toggleCompare(driver.driverExternalId);
      return;
    }
    openDriver(driver.driverExternalId, trigger);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrer par pilote, code (VER) ou écurie…"
            aria-label="Rechercher un pilote"
            className="min-h-touch w-full rounded-xl border border-borderSubtle bg-surface pl-9 pr-3 text-xs text-textMain placeholder:text-textMuted focus:border-telemetry focus:outline-none"
          />
        </div>
        <span className="hidden font-mono text-[11px] font-bold text-textMuted sm:block">
          {visible.length}
        </span>
        <div
          role="group"
          aria-label="Mode d'affichage"
          className="flex shrink-0 gap-0.5 rounded-xl border border-borderSubtle bg-surface p-0.5"
        >
          <button
            type="button"
            onClick={() => setMode("cards")}
            aria-pressed={mode === "cards"}
            aria-label="Afficher les cartes"
            className={`grid h-10 w-10 place-items-center rounded-lg transition ${
              mode === "cards"
                ? "bg-surfaceAlt text-telemetry"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setMode("list")}
            aria-pressed={mode === "list"}
            aria-label="Afficher le classement"
            className={`grid h-10 w-10 place-items-center rounded-lg transition ${
              mode === "list"
                ? "bg-surfaceAlt text-telemetry"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            <List className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="my-1.5 w-px bg-borderSubtle" aria-hidden="true" />
          <button
            type="button"
            onClick={toggleCompareMode}
            aria-pressed={compareMode}
            aria-label="Comparer deux pilotes"
            title="Comparer deux pilotes"
            className={`grid h-10 w-10 place-items-center rounded-lg transition ${
              compareMode
                ? "bg-telemetry/15 text-telemetry"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {compareMode && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-telemetry/30 bg-telemetry/[0.06] px-3 py-2">
          <span className="font-mono text-[9px] font-extrabold uppercase tracking-[0.12em] text-telemetry">
            Comparer
          </span>
          <span className="text-[10px] text-textMuted">
            Sélectionne 2 pilotes ({compareIds.length}/2)
          </span>
          <span className="flex flex-1 flex-wrap items-center gap-1">
            {compareIds.map((driverId) => {
              const driver = drivers.find(
                (candidate) => candidate.driverExternalId === driverId,
              );
              if (!driver) return null;
              return (
                <span
                  key={driverId}
                  className="inline-flex items-center gap-1 rounded-full border border-borderSubtle bg-bgMain py-0.5 pl-2 pr-1 font-mono text-[10px] font-bold text-textMain"
                >
                  {driver.code}
                  <button
                    type="button"
                    onClick={() => toggleCompare(driverId)}
                    aria-label={`Retirer ${driver.fullName} de la comparaison`}
                    className="grid h-4 w-4 place-items-center rounded-full text-textMuted hover:text-textMain"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </span>
          <button
            type="button"
            disabled={compareIds.length < 2}
            onClick={() => {
              setSelectedId(null);
              updateUrl(null, "replace");
              setCompareOpen(true);
            }}
            className="min-h-touch rounded-lg bg-telemetry px-3 font-mono text-[10px] font-extrabold uppercase tracking-[0.08em] text-black transition disabled:cursor-not-allowed disabled:opacity-40"
          >
            Comparer
          </button>
        </div>
      )}

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-borderSubtle bg-surface/50 px-4 py-10 text-center text-xs text-textMuted">
          Aucun pilote ne correspond à cette recherche.
        </p>
      ) : mode === "cards" ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((driver) => (
            <li key={driver.driverExternalId}>
              <DriverCard
                driver={driver}
                seasonYear={seasonYear}
                isChampion={driver.driverExternalId === championId}
                isFavorite={driver.driverExternalId === favoriteId}
                compareMode={compareMode}
                compareSelected={compareIds.includes(
                  driver.driverExternalId,
                )}
                onOpen={(trigger) => handleDriverAction(driver, trigger)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
          {visible.map((driver) => (
            <li key={driver.driverExternalId}>
              <button
                type="button"
                onClick={(event) =>
                  handleDriverAction(driver, event.currentTarget)
                }
                aria-pressed={
                  compareMode
                    ? compareIds.includes(driver.driverExternalId)
                    : undefined
                }
                className={`flex w-full items-center gap-3 border-t border-borderSubtle px-3.5 py-2.5 text-left transition first:border-t-0 hover:bg-surfaceAlt ${
                  compareMode &&
                  compareIds.includes(driver.driverExternalId)
                    ? "bg-telemetry/10 shadow-[inset_3px_0_0_#00D2BE]"
                    : ""
                }`}
              >
                <span className="w-6 shrink-0 text-right font-mono text-xs font-black text-textMuted">
                  {driver.position}
                </span>
                <DriverAvatar
                  code={driver.code}
                  headshotUrl={driver.headshotUrl}
                  teamColorHex={driver.teamColorHex}
                  size={32}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-xs font-extrabold text-textMain">
                      {driver.fullName}
                    </span>
                    {driver.driverExternalId === favoriteId && (
                      <Star
                        className="h-3 w-3 shrink-0 fill-amber-300 text-amber-300"
                        role="img"
                        aria-label="Pilote favori"
                      />
                    )}
                    {compareMode &&
                      compareIds.includes(driver.driverExternalId) && (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-telemetry"
                          role="img"
                          aria-label="Sélectionné pour comparer"
                        />
                      )}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-textMuted">
                    {driver.teamName}
                    {driver.nationality && (
                      <>
                        {" · "}
                        <CountryFlag
                          iso={driverIso(driver)}
                          label={driverNationalityLabel(driver.nationality)}
                          size={13}
                          className="align-[-2px]"
                        />{" "}
                        {driverNationalityLabel(driver.nationality)}
                      </>
                    )}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-xs font-extrabold text-telemetry">
                    {formatPoints(driver.points)}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
                    {driver.wins} vic.
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-[11px] text-textMuted">
        {round !== null
          ? `Classement officiel après la manche ${round}.`
          : "Classement officiel de la saison."}{" "}
        Appuie sur un pilote pour ouvrir sa fiche.
      </p>

      {selected && (
        <DriverSheet
          driver={selected}
          seasonYear={seasonYear}
          rows={seasonRows}
          loading={selectedLoading}
          historyLoaded={selectedHistory !== undefined}
          error={selectedError}
          career={career}
          seasonComplete={seasonComplete}
          isChampion={selected.driverExternalId === championId}
          onPrevious={() => navigateRelative(-1)}
          onNext={() => navigateRelative(1)}
          onClose={closeDriver}
        />
      )}

      {compareOpen && compareStats.length === 2 && (
        <DriverCompare
          left={compareStats[0]!}
          right={compareStats[1]!}
          seasonYear={seasonYear}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}

function DriverCard({
  driver,
  seasonYear,
  isChampion,
  isFavorite,
  compareMode,
  compareSelected,
  onOpen,
}: {
  driver: DriverStandingView;
  seasonYear: number;
  isChampion: boolean;
  isFavorite: boolean;
  compareMode: boolean;
  compareSelected: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const iso = driverIso(driver);
  const nationality = driverNationalityLabel(driver.nationality);

  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      aria-label={
        compareMode
          ? `Sélectionner ${driver.fullName} pour comparer`
          : `Ouvrir la fiche de ${driver.fullName}`
      }
      aria-pressed={compareMode ? compareSelected : undefined}
      className={`group relative w-full overflow-hidden rounded-2xl border border-borderSubtle bg-surface p-3 text-left transition hover:-translate-y-0.5 hover:border-textMuted/40 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-telemetry/60 ${
        compareSelected
          ? "ring-2 ring-telemetry/60 shadow-[0_0_24px_-14px_rgba(0,210,190,0.8)]"
          : isChampion
            ? "ring-1 ring-amber-300/40 shadow-[0_0_28px_-14px_rgba(251,191,36,0.8)]"
            : ""
      }`}
      style={
        {
          backgroundImage: `radial-gradient(120% 90% at 100% 0%, ${driver.teamColorHex}30 0%, transparent 58%), linear-gradient(180deg, #1C2230 0%, #141821 68%)`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: driver.teamColorHex }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 right-1 font-mono text-6xl font-black leading-none tracking-tighter"
        style={{ color: driver.teamColorHex, opacity: 0.22 }}
      >
        {driver.number ?? driver.code}
      </span>

      <span className="relative flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${positionBadge(
            driver.position,
          )}`}
          title={
            isChampion
              ? `Champion du monde ${seasonYear}`
              : undefined
          }
        >
          P{driver.position}
          {isChampion && <Trophy className="h-2.5 w-2.5" aria-hidden="true" />}
        </span>
        <span className="flex items-center gap-1.5">
          {isFavorite && (
            <Star
              className="h-3.5 w-3.5 fill-amber-300 text-amber-300"
              role="img"
              aria-label="Pilote favori"
            />
          )}
          {compareSelected && (
            <span className="grid h-4 w-4 place-items-center rounded-full bg-telemetry text-black">
              <Check className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          {iso && (
            <CountryFlag iso={iso} label={nationality} size={19} />
          )}
        </span>
      </span>

      <span className="relative mt-3 flex min-w-0 items-center gap-2.5">
        <DriverAvatar
          code={driver.code}
          headshotUrl={driver.headshotUrl}
          teamColorHex={driver.teamColorHex}
          size={44}
        />
        <span className="min-w-0">
          <span className="block font-mono text-[10px] font-bold tracking-[0.14em] text-textMuted">
            {driver.code}
          </span>
          <span className="mt-0.5 block min-h-[2.2em] text-[13px] font-extrabold leading-tight text-textMain line-clamp-2">
            {driver.fullName}
          </span>
          <span className="mt-1 block truncate text-[10px] text-textMuted">
            {driver.teamName}
          </span>
        </span>
      </span>

      <span className="relative mt-3 flex items-end justify-between gap-2 border-t border-white/5 pt-2.5">
        <span>
          <span className="block font-mono text-[15px] font-extrabold tracking-tight text-telemetry">
            {formatPoints(driver.points)}
          </span>
          <span className="mt-0.5 block text-[9px] uppercase tracking-[0.1em] text-textMuted">
            points
          </span>
        </span>
        <span className="text-right">
          <span className="block font-mono text-[15px] font-extrabold tracking-tight text-textMain">
            {driver.wins}
          </span>
          <span className="mt-0.5 block text-[9px] uppercase tracking-[0.1em] text-textMuted">
            victoire{driver.wins === 1 ? "" : "s"}
          </span>
        </span>
      </span>
    </button>
  );
}

function DriverSheet({
  driver,
  seasonYear,
  rows,
  loading,
  historyLoaded,
  error,
  career,
  seasonComplete,
  isChampion,
  onPrevious,
  onNext,
  onClose,
}: {
  driver: DriverStandingView;
  seasonYear: number;
  rows: DriverSeasonRow[];
  loading: boolean;
  historyLoaded: boolean;
  error?: string;
  career: { wins: number; titles: number; seasons: number } | null;
  seasonComplete: boolean;
  isChampion: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const iso = driverIso(driver);
  const nationality = driverNationalityLabel(driver.nationality);
  const color = driver.teamColorHex;
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);
  const [burstOrigin, setBurstOrigin] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const {
    selectedYear,
    open: openYear,
    close: closeSeason,
    summary: seasonSummary,
    loading: seasonLoading,
    error: seasonError,
  } = useSeasonSummary();

  useEffect(() => {
    closeSeason();
  }, [driver.driverExternalId, closeSeason]);

  const openSeason = useCallback(
    (year: number) => {
      openYear(year);
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
    },
    [openYear],
  );

  const bio = driverBio(driver.driverExternalId);
  const selectedSeasonRow =
    selectedYear === null
      ? null
      : (rows.find((row) => row.seasonYear === selectedYear) ?? null);
  const seasonFocus: SeasonFocus = selectedSeasonRow
    ? {
        kind: "driver",
        name: driver.fullName,
        teamName: selectedSeasonRow.teamName,
        color: selectedSeasonRow.teamColorHex,
        position: selectedSeasonRow.position,
        points: selectedSeasonRow.points,
        wins: selectedSeasonRow.wins,
      }
    : {
        kind: "driver",
        name: driver.fullName,
        teamName: driver.teamName,
        color: driver.teamColorHex,
        position: driver.position,
        points: driver.points,
        wins: driver.wins,
      };

  useEffect(() => {
    sheetRef.current?.focus();

    const measure = () => {
      const rect = avatarRef.current?.getBoundingClientRect();
      if (rect) {
        setBurstOrigin({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      }
    };
    const frame = requestAnimationFrame(measure);

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const dialog = sheetRef.current;
      if (!dialog) return;
      const focusables = [
        ...dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => element.offsetParent !== null);
      if (focusables.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (
        event.shiftKey &&
        (document.activeElement === first || document.activeElement === dialog)
      ) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("resize", measure);
    document.addEventListener("keydown", handleTab);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      document.removeEventListener("keydown", handleTab);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          selectedYear !== null ? "season-sheet-title" : "driver-sheet-title"
        }
        className="relative z-[2] flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl focus:outline-none md:max-h-[88dvh] md:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          ref={scrollRef}
          className="relative flex-1 overflow-y-auto overscroll-contain"
        >
          {selectedYear !== null && (
            <SeasonDetail
              focusYear={selectedYear}
              activeSeasonYear={seasonYear}
              seasonComplete={seasonComplete}
              focus={seasonFocus}
              highlightKey={driver.driverExternalId}
              summary={seasonSummary}
              loading={seasonLoading}
              error={seasonError}
              onBack={() => {
                closeSeason();
                requestAnimationFrame(() => {
                  scrollRef.current?.scrollTo({ top: 0 });
                  sheetRef.current?.focus();
                });
              }}
              onClose={onClose}
            />
          )}

          <div className={selectedYear !== null ? "hidden" : undefined}>
          <div
            className="relative overflow-hidden border-b border-borderSubtle px-5 pb-4 pt-6"
            style={{
              background: `radial-gradient(90% 130% at 92% -20%, ${color}99 0%, transparent 62%), linear-gradient(160deg, ${color}33 0%, #141821 74%)`,
            }}
          >
            {isChampion && (
              <span
                className="champion-glow pointer-events-none absolute inset-0"
                aria-hidden="true"
              />
            )}
            {isChampion && (
              <span
                className="champion-shimmer pointer-events-none absolute inset-y-0 -left-1/3 w-1/2"
                aria-hidden="true"
              />
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-8 right-2 select-none font-mono text-[138px] font-black leading-none tracking-tighter"
              style={{ color, opacity: 0.28 }}
            >
              {driver.number ?? driver.code}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche pilote"
              className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-black/40 text-textMuted backdrop-blur transition hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="relative z-[1] flex items-center gap-3.5">
              <div className="relative shrink-0" ref={avatarRef}>
                {isChampion && (
                  <span
                    className="champion-shockwave pointer-events-none absolute -inset-2 rounded-full"
                    aria-hidden="true"
                  />
                )}
                {isChampion && (
                  <span
                    className="champion-avatar-ring pointer-events-none absolute -inset-1.5 rounded-full"
                    aria-hidden="true"
                  />
                )}
                <DriverAvatar
                  code={driver.code}
                  headshotUrl={driver.headshotUrl}
                  teamColorHex={color}
                  size={84}
                  className="shadow-lg"
                />
              </div>
              <div className="min-w-0 pr-8">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMain">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate">{driver.teamName}</span>
                  </span>
                  {isChampion && (
                    <span className="result-pop inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-300/15 px-2 py-1 font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-amber-200">
                      <Trophy className="h-3 w-3" aria-hidden="true" />
                      Champion du monde {seasonYear}
                    </span>
                  )}
                </div>
                <h2
                  id="driver-sheet-title"
                  className={`mt-1.5 text-2xl font-black leading-none tracking-tight text-white ${
                    isChampion
                      ? "drop-shadow-[0_0_20px_rgba(251,191,36,0.45)]"
                      : ""
                  }`}
                >
                  {driver.fullName}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-textMuted">
                  <span className="font-mono font-bold text-textMain">
                    {driver.code}
                  </span>
                  {nationality && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        <CountryFlag
                          iso={iso}
                          label={nationality}
                          size={17}
                          className="align-[-2px]"
                        />{" "}
                        {nationality}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{seasonYear}</span>
                </div>
              </div>
            </div>

            <div className="relative z-[1] mt-4 flex items-end justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPrevious}
                  aria-label="Pilote précédent"
                  title="Pilote précédent (←)"
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/35 text-textMain backdrop-blur transition hover:bg-black/60 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="flex items-baseline gap-0.5 font-mono">
                  <span className="text-lg font-bold text-textMuted">#</span>
                  <span
                    className={`text-4xl font-black leading-none tracking-tighter ${
                      isChampion ? "text-amber-200" : "text-white"
                    }`}
                    style={{
                      textShadow: isChampion
                        ? "0 2px 26px rgba(251,191,36,0.65)"
                        : `0 2px 22px ${color}88`,
                    }}
                  >
                    {driver.number ?? "—"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Pilote suivant"
                  title="Pilote suivant (→)"
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/35 text-textMain backdrop-blur transition hover:bg-black/60 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {career && (
                <span className="text-right">
                  <span className="block text-[9px] uppercase tracking-[0.14em] text-textMuted">
                    Carrière
                  </span>
                  <span className="mt-1 block text-[11px] text-textMuted">
                    <strong className="font-mono text-sm font-extrabold text-textMain">
                      {career.wins}
                    </strong>{" "}
                    victoire{career.wins === 1 ? "" : "s"} ·{" "}
                    <strong className="font-mono text-sm font-extrabold text-textMain">
                      {career.seasons}
                    </strong>{" "}
                    saison{career.seasons === 1 ? "" : "s"}
                  </span>
                </span>
              )}
            </div>
          </div>

          <div className="space-y-4 p-4">
            <div className="grid grid-cols-4 gap-2">
              <StatTile label="Championnat" value={`P${driver.position}`} accent="gold" />
              <StatTile label={`Points ${seasonYear}`} value={formatPoints(driver.points)} accent="teal" />
              <StatTile label="Victoires" value={String(driver.wins)} />
              <StatTile label="Podiums" value={String(driver.podiums)} />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-dashed border-borderSubtle bg-white/[0.015] px-3 py-2 text-[10px] text-textMuted">
              <span>
                <strong className="font-mono font-extrabold text-textMain">
                  {driver.poles}
                </strong>{" "}
                poles
              </span>
              <span>
                <strong className="font-mono font-extrabold text-textMain">
                  {driver.fastestLaps}
                </strong>{" "}
                meilleurs tours
              </span>
              <span>
                <strong className="font-mono font-extrabold text-textMain">
                  {driver.starts}
                </strong>{" "}
                départs
              </span>
              {career && (
                <span>
                  <strong className="font-mono font-extrabold text-textMain">
                    {career.titles}
                  </strong>{" "}
                  titre{career.titles === 1 ? "" : "s"}
                </span>
              )}
            </div>

            {bio && (
              <section className="rounded-2xl border border-borderSubtle bg-white/[0.015] p-3">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-textMain">
                  <BookOpen
                    className="h-3.5 w-3.5 text-amber-300"
                    aria-hidden="true"
                  />
                  Histoire du pilote
                </h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-textMuted">
                  {bio}
                </p>
              </section>
            )}

            <DriverHistoryChart
              key={driver.driverExternalId}
              rows={rows}
              seasonYear={seasonYear}
              onSelectYear={openSeason}
            />

            <p className="flex items-center justify-center gap-1.5 text-center text-[9px] text-textMuted">
              <CalendarDays className="h-3 w-3" aria-hidden="true" />
              Clique sur une barre ou une saison pour ouvrir sa fiche.
            </p>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-textMain">
                  <BarChart3 className="h-3.5 w-3.5 text-telemetry" aria-hidden="true" />
                  Stats par saison
                </h3>
                <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-textMuted">
                  {loading && !historyLoaded
                    ? "chargement…"
                    : `${rows.length} saison${rows.length === 1 ? "" : "s"}`}
                </span>
              </div>

              {error && rows.length <= 1 && (
                <p className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-200">
                  {error}
                </p>
              )}

              <div className="overflow-hidden rounded-2xl border border-borderSubtle bg-bgMain">
                <div className="grid grid-cols-[60px_1fr_42px_64px] gap-2 border-b border-borderSubtle bg-surfaceAlt px-2.5 py-2 font-mono text-[8.5px] uppercase tracking-[0.12em] text-textMuted">
                  <span>Saison</span>
                  <span>Écurie</span>
                  <span className="text-right">Pos.</span>
                  <span className="text-right">Points</span>
                </div>
                <div className="max-h-60 overflow-y-auto overscroll-contain">
                  {loading && !historyLoaded ? (
                    <SeasonSkeleton />
                  ) : (
                    rows.map((row) => (
                      <SeasonRow
                        key={row.seasonYear}
                        row={row}
                        current={row.seasonYear === seasonYear}
                        champion={
                          row.position === 1 &&
                          (row.seasonYear !== seasonYear || seasonComplete)
                        }
                        onSelect={openSeason}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>

            <p className="flex items-center justify-center gap-1.5 text-center text-[10px] text-textMuted">
              <Trophy
                className="h-3 w-3 text-amber-300"
                aria-hidden="true"
              />
              Titre mondial · Historique officiel Jolpica, mis en cache par APEX
              GRID.
            </p>
          </div>
          </div>
        </div>
      </div>

      {isChampion && burstOrigin && (
        <span
          className="pointer-events-none fixed inset-0 z-[3] overflow-hidden"
          aria-hidden="true"
        >
          <ChampionConfetti teamColor={color} origin={burstOrigin} />
        </span>
      )}
    </div>
  );
}

function StatTile({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "gold" | "teal";
}) {
  const valueClass =
    accent === "gold"
      ? "text-amber-300"
      : accent === "teal"
        ? "text-telemetry"
        : "text-textMain";
  return (
    <div className="rounded-xl border border-borderSubtle bg-bgMain px-1 py-2 text-center">
      <span className={`block font-mono text-base font-extrabold leading-none tracking-tight ${valueClass}`}>
        {value}
      </span>
      <span className="mt-1.5 block text-[8px] uppercase leading-tight tracking-[0.08em] text-textMuted">
        {label}
      </span>
    </div>
  );
}

function SeasonRow({
  row,
  current,
  champion,
  onSelect,
}: {
  row: DriverSeasonRow;
  current: boolean;
  champion: boolean;
  onSelect: (seasonYear: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(row.seasonYear)}
      title={`Ouvrir la saison ${row.seasonYear}`}
      aria-label={`Ouvrir la saison ${row.seasonYear}`}
      className={`grid w-full grid-cols-[60px_1fr_42px_64px] items-center gap-2 border-t border-white/5 px-2.5 py-2 text-left text-[10.5px] transition first:border-t-0 hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-telemetry/50 ${
        current ? "bg-racingRed/10 shadow-[inset_3px_0_0_#E10600]" : ""
      }`}
    >
      <span className="flex items-center gap-1 font-mono text-[11px] font-extrabold text-textMain">
        {row.seasonYear}
        {champion && (
          <span
            role="img"
            aria-label={`Champion du monde ${row.seasonYear}`}
            title={`Champion du monde ${row.seasonYear}`}
            className="inline-flex shrink-0 text-amber-300"
          >
            <Trophy className="h-3 w-3" aria-hidden="true" />
          </span>
        )}
        {current && (
          <span
            aria-label="Saison en cours"
            title="Saison en cours"
            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-racingRedLight shadow-[0_0_7px_rgba(255,68,56,0.8)]"
          />
        )}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-textMuted">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: row.teamColorHex }}
        />
        <span className="truncate">{row.teamName}</span>
      </span>
      <span className="text-right font-mono text-[10px] font-extrabold text-textMain">
        P{row.position}
      </span>
      <span className="text-right font-mono text-[10.5px] font-extrabold text-telemetry">
        {formatPoints(row.points)}
        <small className="mt-0.5 block font-mono text-[8.5px] font-semibold text-textMuted">
          {row.wins} vic.
        </small>
      </span>
    </button>
  );
}

function SeasonSkeleton() {
  return (
    <div className="space-y-1 p-2">
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          className="flex animate-pulse items-center gap-2 rounded-lg bg-surfaceAlt/60 px-2 py-2"
        >
          <span className="h-2.5 w-8 rounded bg-borderSubtle" />
          <span className="h-2.5 flex-1 rounded bg-borderSubtle" />
          <span className="h-2.5 w-6 rounded bg-borderSubtle" />
          <Loader2 className="h-3 w-3 animate-spin text-textMuted" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

