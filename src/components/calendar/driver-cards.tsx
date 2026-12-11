"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  BarChart3,
  LayoutGrid,
  List,
  Loader2,
  Search,
  Trophy,
  X,
} from "lucide-react";

import type { DriverStandingView } from "@/lib/calendar-types";
import {
  driverNationalityIso,
  driverNationalityLabel,
} from "@/lib/driver-nationality";

import { CountryFlag } from "@/components/ui/country-flag";
import { DriverAvatar } from "@/components/ui/driver-avatar";

type DriverSeasonRow = {
  seasonYear: number;
  teamName: string;
  teamColorHex: string;
  position: number;
  points: string;
  wins: number;
};

type HistoryResponse = {
  seasons?: DriverSeasonRow[];
  partial?: boolean;
  error?: string;
};

type Mode = "cards" | "list";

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

export function DriverCards({
  drivers,
  seasonYear,
  round,
  seasonComplete = false,
}: {
  drivers: DriverStandingView[];
  seasonYear: number;
  round: number | null;
  /** True when every round of the season has been raced. */
  seasonComplete?: boolean;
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
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const requested = useRef(new Set<string>());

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

  // Load the career table the first time a driver sheet opens.
  useEffect(() => {
    if (!selectedId || histories[selectedId] || requested.current.has(selectedId)) {
      return;
    }
    requested.current.add(selectedId);
    const controller = new AbortController();
    setLoadingId(selectedId);

    fetch(`/api/drivers/${encodeURIComponent(selectedId)}/seasons`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("HISTORY_UNAVAILABLE");
        return (await response.json()) as HistoryResponse;
      })
      .then((payload) => {
        if (!payload.seasons) throw new Error("HISTORY_UNAVAILABLE");
        setHistories((current) => ({
          ...current,
          [selectedId]: payload.seasons ?? [],
        }));
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          requested.current.delete(selectedId);
          return;
        }
        requested.current.delete(selectedId);
        setHistoryErrors((current) => ({
          ...current,
          [selectedId]: "Historique indisponible pour le moment.",
        }));
      })
      .finally(() => {
        setLoadingId((current) => (current === selectedId ? null : current));
      });

    return () => controller.abort();
  }, [selectedId, histories]);

  useEffect(() => {
    if (!selected) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedId(null);
    };
    document.addEventListener("keydown", handleKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selected]);

  const seasonRows = useMemo(() => {
    if (!selected) return [];
    const base = selectedHistory ?? [];
    const current = currentSeasonRow(selected, seasonYear);
    const merged = base.some((row) => row.seasonYear === seasonYear)
      ? base
      : [current, ...base];
    return [...merged].sort((a, b) => b.seasonYear - a.seasonYear);
  }, [selected, selectedHistory, seasonYear]);

  const career = useMemo(() => {
    if (!selectedHistory) return null;
    const wins = selectedHistory.reduce((sum, row) => sum + row.wins, 0);
    const titles = selectedHistory.filter(
      (row) =>
        row.position === 1 &&
        (row.seasonYear !== seasonYear || seasonComplete),
    ).length;
    return { wins, titles, seasons: seasonRows.length };
  }, [selectedHistory, seasonRows.length, seasonYear, seasonComplete]);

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
        </div>
      </div>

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
                onOpen={() => setSelectedId(driver.driverExternalId)}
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
                onClick={() => setSelectedId(driver.driverExternalId)}
                className="flex w-full items-center gap-3 border-t border-borderSubtle px-3.5 py-2.5 text-left transition first:border-t-0 hover:bg-surfaceAlt"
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
                  <span className="block truncate text-xs font-extrabold text-textMain">
                    {driver.fullName}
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
          loading={loadingId === selected.driverExternalId}
          historyLoaded={selectedHistory !== undefined}
          error={selectedError}
          career={career}
          seasonComplete={seasonComplete}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}

function DriverCard({
  driver,
  onOpen,
}: {
  driver: DriverStandingView;
  onOpen: () => void;
}) {
  const iso = driverIso(driver);
  const nationality = driverNationalityLabel(driver.nationality);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Ouvrir la fiche de ${driver.fullName}`}
      className="group relative w-full overflow-hidden rounded-2xl border border-borderSubtle bg-surface p-3 text-left transition hover:-translate-y-0.5 hover:border-textMuted/40 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-telemetry/60"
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
          className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-extrabold ${positionBadge(
            driver.position,
          )}`}
        >
          P{driver.position}
        </span>
        {iso && (
          <CountryFlag iso={iso} label={nationality} size={19} />
        )}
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
  onClose: () => void;
}) {
  const iso = driverIso(driver);
  const nationality = driverNationalityLabel(driver.nationality);
  const color = driver.teamColorHex;
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sheetRef.current?.focus();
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
        aria-labelledby="driver-sheet-title"
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl focus:outline-none md:max-h-[88dvh] md:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative flex-1 overflow-y-auto overscroll-contain">
          <div
            className="relative overflow-hidden border-b border-borderSubtle px-5 pb-4 pt-6"
            style={{
              background: `radial-gradient(90% 130% at 92% -20%, ${color}99 0%, transparent 62%), linear-gradient(160deg, ${color}33 0%, #141821 74%)`,
            }}
          >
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
              <DriverAvatar
                code={driver.code}
                headshotUrl={driver.headshotUrl}
                teamColorHex={color}
                size={84}
                className="shadow-lg"
              />
              <div className="min-w-0 pr-8">
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-white/10 bg-black/35 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMain">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate">{driver.teamName}</span>
                </span>
                <h2
                  id="driver-sheet-title"
                  className="mt-1.5 text-2xl font-black leading-none tracking-tight text-white"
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
              <span className="flex items-baseline gap-0.5 font-mono">
                <span className="text-lg font-bold text-textMuted">#</span>
                <span
                  className="text-4xl font-black leading-none tracking-tighter text-white"
                  style={{ textShadow: `0 2px 22px ${color}88` }}
                >
                  {driver.number ?? "—"}
                </span>
              </span>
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
}: {
  row: DriverSeasonRow;
  current: boolean;
  champion: boolean;
}) {
  return (
    <div
      className={`grid grid-cols-[60px_1fr_42px_64px] items-center gap-2 border-t border-white/5 px-2.5 py-2 text-[10.5px] first:border-t-0 ${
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
    </div>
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
