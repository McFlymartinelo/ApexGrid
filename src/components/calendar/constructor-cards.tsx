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
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Search,
  Star,
  Trophy,
  Users,
  X,
} from "lucide-react";

import type {
  ConstructorStandingView,
  DriverStandingView,
} from "@/lib/calendar-types";
import { carSpec } from "@/lib/car-3d/specs";
import { constructorBio } from "@/lib/constructor-bios";
import { driverLastName } from "@/lib/driver-name";
import { constructorIdForTeamName } from "@/lib/f1-metadata";

import { TeamLogo } from "@/components/ui/team-logo";

import { CarThumbnail } from "./car-thumbnail";
import {
  ConstructorCar,
  type CarDriver,
  type EngineMate,
} from "./constructor-car";
import type {
  ConstructorCareer,
  ConstructorSeasonRow,
} from "./constructor-types";
import { DriverHistoryChart } from "./driver-history-chart";
import { SeasonDetail, type SeasonFocus } from "./season-detail";
import { useSeasonSummary } from "./use-season-summary";

type HistoryResponse = {
  seasons?: ConstructorSeasonRow[];
  partial?: boolean;
  error?: string;
};

type Mode = "cards" | "list";
type SheetTab = "car" | "history";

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

function teamInitials(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean)
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

function positionBadge(position: number): string {
  if (position === 1) return "bg-amber-300 text-black border-amber-300";
  if (position === 2) return "bg-slate-300 text-black border-slate-300";
  if (position === 3) return "bg-amber-600 text-black border-amber-500";
  return "border-borderSubtle bg-black/30 text-textMuted";
}

function currentSeasonRow(
  team: ConstructorStandingView,
  seasonYear: number,
): ConstructorSeasonRow {
  return {
    seasonYear,
    teamName: team.teamName,
    teamColorHex: team.teamColorHex,
    position: team.position,
    points: team.points,
    wins: team.wins,
  };
}

function seasonRowsFor(
  team: ConstructorStandingView,
  history: ConstructorSeasonRow[] | undefined,
  seasonYear: number,
): ConstructorSeasonRow[] {
  const base = history ?? [];
  const current = currentSeasonRow(team, seasonYear);
  const merged = base.some((row) => row.seasonYear === seasonYear)
    ? base
    : [current, ...base];
  return [...merged].sort((a, b) => b.seasonYear - a.seasonYear);
}

function careerFor(
  history: ConstructorSeasonRow[] | undefined,
  rows: ConstructorSeasonRow[],
  seasonYear: number,
  seasonComplete: boolean,
): ConstructorCareer | null {
  if (!history) return null;
  const wins = history.reduce((sum, row) => sum + row.wins, 0);
  const titles = history.filter(
    (row) =>
      row.position === 1 &&
      (row.seasonYear !== seasonYear || seasonComplete),
  ).length;
  return { wins, titles, seasons: rows.length };
}

export function ConstructorCards({
  constructors,
  drivers,
  seasonYear,
  round,
  seasonComplete = false,
  favoriteTeam = null,
}: {
  constructors: ConstructorStandingView[];
  /** Current drivers, whose race numbers are shown on the 3D cars. */
  drivers: DriverStandingView[];
  seasonYear: number;
  round: number | null;
  /** True when every round of the season has been raced. */
  seasonComplete?: boolean;
  /** `users.favorite_team`, pinned with a star. */
  favoriteTeam?: string | null;
}) {
  const [mode, setMode] = useState<Mode>("cards");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [histories, setHistories] = useState<
    Record<string, ConstructorSeasonRow[]>
  >({});
  const [historyErrors, setHistoryErrors] = useState<
    Record<string, string | undefined>
  >({});
  const [loadingHistories, setLoadingHistories] = useState<
    Record<string, boolean>
  >({});

  const requested = useRef(new Set<string>());
  const historiesRef = useRef(histories);
  const constructorsRef = useRef(constructors);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    historiesRef.current = histories;
  }, [histories]);

  useEffect(() => {
    constructorsRef.current = constructors;
  }, [constructors]);

  const isFavorite = useCallback(
    (team: ConstructorStandingView) =>
      Boolean(favoriteTeam) && team.teamName === favoriteTeam,
    [favoriteTeam],
  );

  const visible = useMemo(() => {
    const needle = normalize(query);
    return [...constructors]
      .filter((team) =>
        needle.length === 0
          ? true
          : normalize(team.teamName).includes(needle),
      )
      .sort((a, b) => a.position - b.position);
  }, [constructors, query]);

  /** Only a finished season has an official World Champion. */
  const championId = useMemo(
    () =>
      seasonComplete
        ? (constructors.find((team) => team.position === 1)
            ?.constructorExternalId ?? null)
        : null,
    [constructors, seasonComplete],
  );

  const selected = useMemo(
    () =>
      constructors.find(
        (team) => team.constructorExternalId === selectedId,
      ) ?? null,
    [constructors, selectedId],
  );
  const selectedHistory = selected
    ? histories[selected.constructorExternalId!]
    : undefined;
  const selectedError = selected
    ? historyErrors[selected.constructorExternalId!]
    : undefined;
  const selectedLoading = selected
    ? Boolean(loadingHistories[selected.constructorExternalId!])
    : false;

  const requestHistory = useCallback((constructorId: string | null) => {
    if (
      !constructorId ||
      historiesRef.current[constructorId] ||
      requested.current.has(constructorId)
    ) {
      return;
    }
    requested.current.add(constructorId);
    setLoadingHistories((current) => ({ ...current, [constructorId]: true }));

    fetch(`/api/constructors/${encodeURIComponent(constructorId)}/seasons`)
      .then(async (response) => {
        if (!response.ok) throw new Error("HISTORY_UNAVAILABLE");
        return (await response.json()) as HistoryResponse;
      })
      .then((payload) => {
        if (!payload.seasons) throw new Error("HISTORY_UNAVAILABLE");
        setHistories((current) => {
          const next = { ...current, [constructorId]: payload.seasons ?? [] };
          historiesRef.current = next;
          return next;
        });
        setHistoryErrors((current) => ({
          ...current,
          [constructorId]: undefined,
        }));
      })
      .catch(() => {
        requested.current.delete(constructorId);
        setHistoryErrors((current) => ({
          ...current,
          [constructorId]: "Historique indisponible pour le moment.",
        }));
      })
      .finally(() => {
        setLoadingHistories((current) => ({
          ...current,
          [constructorId]: false,
        }));
      });
  }, []);

  useEffect(() => {
    if (selectedId) requestHistory(selectedId);
  }, [selectedId, requestHistory]);

  const openConstructor = useCallback(
    (constructorId: string | null, trigger?: HTMLButtonElement | null) => {
      if (!constructorId) return;
      if (trigger) lastTriggerRef.current = trigger;
      setSelectedId(constructorId);
      requestHistory(constructorId);
    },
    [requestHistory],
  );

  const closeConstructor = useCallback(() => {
    setSelectedId(null);
    requestAnimationFrame(() => lastTriggerRef.current?.focus());
  }, []);

  const navigateRelative = useCallback(
    (delta: number) => {
      if (!selectedId) return;
      const list = (visible.length > 0 ? visible : constructors).filter(
        (team) => team.constructorExternalId !== null,
      );
      const index = list.findIndex(
        (team) => team.constructorExternalId === selectedId,
      );
      if (index < 0) return;
      const next = list[(index + delta + list.length) % list.length]!;
      setSelectedId(next.constructorExternalId);
      requestHistory(next.constructorExternalId);
    },
    [selectedId, visible, constructors, requestHistory],
  );

  useEffect(() => {
    if (!selected) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeConstructor();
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
  }, [selected, closeConstructor, navigateRelative]);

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

  const carDrivers = useMemo<CarDriver[]>(
    () =>
      drivers
        .filter(
          (driver) =>
            selectedId !== null &&
            constructorIdForTeamName(driver.teamName) === selectedId,
        )
        // Sorted by standings: substitutes come after the two regular drivers.
        .slice(0, 2)
        .map((driver) => ({
          id: driver.driverExternalId,
          name: driverLastName(driver.fullName),
          number: driver.number,
        })),
    [drivers, selectedId],
  );

  const engineMates = useMemo<EngineMate[]>(() => {
    const powerUnit = carSpec(selectedId, seasonYear)?.powerUnit;
    if (!powerUnit) return [];
    return constructors.flatMap((team) => {
      const id = team.constructorExternalId;
      return id !== null &&
        id !== selectedId &&
        carSpec(id, seasonYear)?.powerUnit === powerUnit
        ? [{ id, name: team.teamName, color: team.teamColorHex }]
        : [];
    });
  }, [constructors, selectedId, seasonYear]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filtrer par écurie…"
            aria-label="Rechercher une écurie"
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
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-borderSubtle bg-surface/50 px-4 py-10 text-center text-xs text-textMuted">
          Aucune écurie ne correspond à cette recherche.
        </p>
      ) : mode === "cards" ? (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((team) => (
            <li key={team.teamName}>
              <ConstructorCard
                team={team}
                seasonYear={seasonYear}
                isChampion={
                  team.constructorExternalId !== null &&
                  team.constructorExternalId === championId
                }
                isFavorite={isFavorite(team)}
                onOpen={(trigger) =>
                  openConstructor(team.constructorExternalId, trigger)
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
          {visible.map((team) => (
            <li key={team.teamName}>
              <button
                type="button"
                onClick={(event) =>
                  openConstructor(team.constructorExternalId, event.currentTarget)
                }
                className="flex w-full items-center gap-3 border-t border-borderSubtle px-3.5 py-2.5 text-left transition first:border-t-0 hover:bg-surfaceAlt"
              >
                <span className="w-6 shrink-0 text-right font-mono text-xs font-black text-textMuted">
                  {team.position}
                </span>
                <TeamLogo
                  teamName={team.teamName}
                  seasonYear={seasonYear}
                  teamColorHex={team.teamColorHex}
                  size={26}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1">
                    <span className="truncate text-xs font-extrabold text-textMain">
                      {team.teamName}
                    </span>
                    {isFavorite(team) && (
                      <Star
                        className="h-3 w-3 shrink-0 fill-amber-300 text-amber-300"
                        role="img"
                        aria-label="Écurie favorite"
                      />
                    )}
                    {team.constructorExternalId !== null &&
                      team.constructorExternalId === championId && (
                        <Trophy
                          className="h-3 w-3 shrink-0 text-amber-300"
                          role="img"
                          aria-label={`Champion du monde ${seasonYear}`}
                        />
                      )}
                  </span>
                  <span className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-bgMain">
                    <span
                      aria-hidden="true"
                      className="block h-full w-full rounded-full"
                      style={{ backgroundColor: team.teamColorHex }}
                    />
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-mono text-xs font-extrabold text-telemetry">
                    {formatPoints(team.points)}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
                    {team.wins} vic.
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
        Appuie sur une écurie pour ouvrir sa fiche.
      </p>

      {selected && (
        <ConstructorSheet
          team={selected}
          seasonYear={seasonYear}
          rows={seasonRows}
          loading={selectedLoading}
          historyLoaded={selectedHistory !== undefined}
          error={selectedError}
          career={career}
          drivers={carDrivers}
          engineMates={engineMates}
          onSelectTeam={openConstructor}
          seasonComplete={seasonComplete}
          isChampion={
            selected.constructorExternalId !== null &&
            selected.constructorExternalId === championId
          }
          onPrevious={() => navigateRelative(-1)}
          onNext={() => navigateRelative(1)}
          onClose={closeConstructor}
        />
      )}
    </div>
  );
}

function ConstructorCard({
  team,
  seasonYear,
  isChampion,
  isFavorite,
  onOpen,
}: {
  team: ConstructorStandingView;
  seasonYear: number;
  isChampion: boolean;
  isFavorite: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const car = carSpec(team.constructorExternalId, seasonYear);
  return (
    <button
      type="button"
      onClick={(event) => onOpen(event.currentTarget)}
      disabled={team.constructorExternalId === null}
      aria-label={`Ouvrir la fiche de ${team.teamName}`}
      className={`group relative w-full overflow-hidden rounded-2xl border border-borderSubtle bg-surface p-3 text-left transition hover:-translate-y-0.5 hover:border-textMuted/40 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-telemetry/60 disabled:cursor-default disabled:hover:translate-y-0 disabled:hover:shadow-none ${
        isChampion
          ? "ring-1 ring-amber-300/40 shadow-[0_0_28px_-14px_rgba(251,191,36,0.8)]"
          : ""
      }`}
      style={
        {
          backgroundImage: `radial-gradient(120% 90% at 100% 0%, ${team.teamColorHex}30 0%, transparent 58%), linear-gradient(180deg, #1C2230 0%, #141821 68%)`,
        } as CSSProperties
      }
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: team.teamColorHex }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 right-1 font-mono text-5xl font-black leading-none tracking-tighter"
        style={{ color: team.teamColorHex, opacity: 0.22 }}
      >
        {teamInitials(team.teamName)}
      </span>

      <span className="relative flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${positionBadge(
            team.position,
          )}`}
          title={isChampion ? `Champion du monde ${seasonYear}` : undefined}
        >
          P{team.position}
          {isChampion && <Trophy className="h-2.5 w-2.5" aria-hidden="true" />}
        </span>
        <span className="flex items-center gap-1.5">
          {isFavorite && (
            <Star
              className="h-3.5 w-3.5 fill-amber-300 text-amber-300"
              role="img"
              aria-label="Écurie favorite"
            />
          )}
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: team.teamColorHex }}
          />
        </span>
      </span>

      {car && <CarThumbnail car={car.key} />}

      <span
        className={`relative flex min-w-0 items-center gap-2.5 ${car ? "mt-1.5" : "mt-3"}`}
      >
        <TeamLogo
          teamName={team.teamName}
          seasonYear={seasonYear}
          teamColorHex={team.teamColorHex}
          size={40}
        />
        <span className="min-w-0">
          <span className="block font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-textMuted">
            Écurie · {seasonYear}
          </span>
          <span className="mt-0.5 block min-h-[2.2em] text-[13px] font-extrabold leading-tight text-textMain line-clamp-2">
            {team.teamName}
          </span>
        </span>
      </span>

      <span className="relative mt-3 flex items-end justify-between gap-2 border-t border-white/5 pt-2.5">
        <span>
          <span className="block font-mono text-[15px] font-extrabold tracking-tight text-telemetry">
            {formatPoints(team.points)}
          </span>
          <span className="mt-0.5 block text-[9px] uppercase tracking-[0.1em] text-textMuted">
            points
          </span>
        </span>
        <span className="text-right">
          <span className="block font-mono text-[15px] font-extrabold tracking-tight text-textMain">
            {team.wins}
          </span>
          <span className="mt-0.5 block text-[9px] uppercase tracking-[0.1em] text-textMuted">
            victoire{team.wins === 1 ? "" : "s"}
          </span>
        </span>
      </span>
    </button>
  );
}

function ConstructorSheet({
  team,
  seasonYear,
  rows,
  loading,
  historyLoaded,
  error,
  career,
  drivers,
  engineMates,
  onSelectTeam,
  seasonComplete,
  isChampion,
  onPrevious,
  onNext,
  onClose,
}: {
  team: ConstructorStandingView;
  seasonYear: number;
  rows: ConstructorSeasonRow[];
  loading: boolean;
  historyLoaded: boolean;
  error?: string;
  career: ConstructorCareer | null;
  drivers: CarDriver[];
  engineMates: EngineMate[];
  onSelectTeam: (constructorId: string) => void;
  seasonComplete: boolean;
  isChampion: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const color = team.teamColorHex;
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<SheetTab>("car");
  /** Null outside the modelled season: the sheet is then history only. */
  const car = carSpec(team.constructorExternalId, seasonYear);
  const showCar = car !== null && tab === "car";

  const {
    selectedYear,
    open: openYear,
    close: closeSeason,
    summary: seasonSummary,
    loading: seasonLoading,
    error: seasonError,
  } = useSeasonSummary();

  // Opening the next team with ←/→ always returns to its history first.
  useEffect(() => {
    closeSeason();
  }, [team.constructorExternalId, closeSeason]);

  const openSeason = useCallback(
    (year: number) => {
      openYear(year);
      requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
    },
    [openYear],
  );

  const bio = constructorBio(team.constructorExternalId);
  const selectedSeasonRow =
    selectedYear === null
      ? null
      : (rows.find((row) => row.seasonYear === selectedYear) ?? null);

  const seasonFocus: SeasonFocus = selectedSeasonRow
    ? {
        kind: "constructor",
        name: selectedSeasonRow.teamName,
        color: selectedSeasonRow.teamColorHex,
        position: selectedSeasonRow.position,
        points: selectedSeasonRow.points,
        wins: selectedSeasonRow.wins,
      }
    : {
        kind: "constructor",
        name: team.teamName,
        color: team.teamColorHex,
        position: team.position,
        points: team.points,
        wins: team.wins,
      };

  useEffect(() => {
    sheetRef.current?.focus();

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

    document.addEventListener("keydown", handleTab);
    return () => document.removeEventListener("keydown", handleTab);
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
          selectedYear !== null
            ? "season-sheet-title"
            : "constructor-sheet-title"
        }
        className={`relative z-[2] flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl focus:outline-none md:max-h-[88dvh] md:rounded-3xl ${
          showCar ? "lg:max-w-5xl" : ""
        }`}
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
              highlightKey={selectedSeasonRow?.teamName}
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
              className="pointer-events-none absolute -bottom-8 right-2 select-none font-mono text-[120px] font-black leading-none tracking-tighter"
              style={{ color, opacity: 0.28 }}
            >
              {teamInitials(team.teamName)}
            </span>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche de l'écurie"
              className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-black/40 text-textMuted backdrop-blur transition hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="relative z-[1] flex items-center gap-3.5">
              <TeamLogo
                teamName={team.teamName}
                seasonYear={seasonYear}
                teamColorHex={color}
                size={62}
                className="shadow-lg"
              />
              <div className="min-w-0 pr-8">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMain">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="truncate">{seasonYear}</span>
                  </span>
                  {isChampion && (
                    <span className="result-pop inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-300/15 px-2 py-1 font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-amber-200">
                      <Trophy className="h-3 w-3" aria-hidden="true" />
                      Champion du monde {seasonYear}
                    </span>
                  )}
                </div>
                <h2
                  id="constructor-sheet-title"
                  className={`mt-1.5 text-2xl font-black leading-none tracking-tight text-white ${
                    isChampion
                      ? "drop-shadow-[0_0_20px_rgba(251,191,36,0.45)]"
                      : ""
                  }`}
                >
                  {team.teamName}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-textMuted">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    Constructeur
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {formatPoints(team.points)} points · {team.wins} victoire
                    {team.wins === 1 ? "" : "s"}
                  </span>
                </div>
              </div>
            </div>

            <div className="relative z-[1] mt-4 flex items-end justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onPrevious}
                  aria-label="Écurie précédente"
                  title="Écurie précédente (←)"
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/35 text-textMain backdrop-blur transition hover:bg-black/60 hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="flex items-baseline gap-0.5 font-mono">
                  <span className="text-lg font-bold text-textMuted">P</span>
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
                    {team.position}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onNext}
                  aria-label="Écurie suivante"
                  title="Écurie suivante (→)"
                  className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-black/35 text-textMain backdrop-blur transition hover:bg-black/60 hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              {career && (
                <span className="text-right">
                  <span className="block text-[9px] uppercase tracking-[0.14em] text-textMuted">
                    Palmarès
                  </span>
                  <span className="mt-1 block text-[11px] text-textMuted">
                    <strong className="font-mono text-sm font-extrabold text-amber-200">
                      {career.titles}
                    </strong>{" "}
                    titre{career.titles === 1 ? "" : "s"} ·{" "}
                    <strong className="font-mono text-sm font-extrabold text-textMain">
                      {career.wins}
                    </strong>{" "}
                    victoire{career.wins === 1 ? "" : "s"}
                  </span>
                </span>
              )}
            </div>
          </div>

          {car && (
            <div
              role="tablist"
              aria-label="Contenu de la fiche"
              className="flex gap-5 border-b border-borderSubtle px-5"
            >
              {(
                [
                  ["car", "Voiture"],
                  ["history", "Historique"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={`-mb-px min-h-touch border-b-2 px-0.5 text-sm font-extrabold transition ${
                    tab === id
                      ? "border-racingRed text-textMain"
                      : "border-transparent text-textMuted hover:text-textMain"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {showCar && (
            <ConstructorCar
              spec={car}
              teamName={team.teamName}
              teamColor={color}
              drivers={drivers}
              engineMates={engineMates}
              onSelectTeam={(id) => {
                onSelectTeam(id);
                // The pressed chip goes away with the team it belonged to.
                sheetRef.current?.focus({ preventScroll: true });
                scrollRef.current?.scrollTo({ top: 0 });
              }}
            />
          )}

          <div className={showCar ? "hidden" : "space-y-4 p-4"}>
            <div className="grid grid-cols-4 gap-2">
              <StatTile
                label="Championnat"
                value={`P${team.position}`}
                accent="gold"
              />
              <StatTile
                label={`Points ${seasonYear}`}
                value={formatPoints(team.points)}
                accent="teal"
              />
              <StatTile label="Victoires" value={String(team.wins)} />
              <StatTile
                label="Titres"
                value={career ? String(career.titles) : "—"}
              />
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1 rounded-xl border border-dashed border-borderSubtle bg-white/[0.015] px-3 py-2 text-[10px] text-textMuted">
              <span>
                <strong className="font-mono font-extrabold text-textMain">
                  {rows.length}
                </strong>{" "}
                saison{rows.length === 1 ? "" : "s"} en championnat
              </span>
              {career && (
                <span>
                  <strong className="font-mono font-extrabold text-textMain">
                    {career.wins}
                  </strong>{" "}
                  victoire{career.wins === 1 ? "" : "s"} au total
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
                  Histoire de l&apos;écurie
                </h3>
                <p className="mt-1.5 text-[11px] leading-relaxed text-textMuted">
                  {bio}
                </p>
              </section>
            )}

            <DriverHistoryChart
              key={team.constructorExternalId ?? team.teamName}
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
                  <BarChart3
                    className="h-3.5 w-3.5 text-telemetry"
                    aria-hidden="true"
                  />
                  Saisons de l&apos;écurie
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
                      <ConstructorSeasonRowView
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
              <Trophy className="h-3 w-3 text-amber-300" aria-hidden="true" />
              Titre mondial · Historique officiel Jolpica, mis en cache par APEX
              GRID.
            </p>
          </div>
          </div>
        </div>
      </div>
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
      <span
        className={`block font-mono text-base font-extrabold leading-none tracking-tight ${valueClass}`}
      >
        {value}
      </span>
      <span className="mt-1.5 block text-[8px] uppercase leading-tight tracking-[0.08em] text-textMuted">
        {label}
      </span>
    </div>
  );
}

function ConstructorSeasonRowView({
  row,
  current,
  champion,
  onSelect,
}: {
  row: ConstructorSeasonRow;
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
          className="h-7 animate-pulse rounded-md bg-surfaceAlt/70"
        />
      ))}
    </div>
  );
}
