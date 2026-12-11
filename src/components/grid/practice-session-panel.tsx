import { LocalTime } from "@/components/grid/local-time";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import {
  EXTRA_SESSION_LABELS,
  EXTRA_SESSION_SHORT_LABELS,
} from "@/lib/domain";
import {
  PRACTICE_COMPOUND_CLASSES,
  PRACTICE_COMPOUND_LABELS,
  PRACTICE_COMPOUND_SHORT,
  formatGapSeconds,
  formatLapSeconds,
  type PracticeCompoundUsage,
} from "@/lib/practice-types";
import type { WeekendExtraSessionView } from "@/lib/weekend-types";

/**
 * Read-only classification of a practice/shootout: position, best lap, gap,
 * laps completed and the tyre compounds used by each driver.
 */
export function PracticeSessionPanel({
  extra,
}: {
  extra: WeekendExtraSessionView;
}) {
  const result = extra.result;
  const label = EXTRA_SESSION_LABELS[extra.type];

  if (!result) {
    return (
      <section className="rounded-2xl border border-dashed border-borderSubtle bg-bgMain/40 p-4">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-textMuted">
          {EXTRA_SESSION_SHORT_LABELS[extra.type]} · {label}
        </p>
        <h2 className="mt-1 text-sm font-extrabold text-textMain">
          Résultats pas encore disponibles
        </h2>
        <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
          Le classement, les temps et les pneus sont importés depuis OpenF1
          après la séance. La synchronisation de ce week-end est en attente.
        </p>
      </section>
    );
  }

  const record = result.rows.reduce<{
    code: string;
    bestLapSeconds: number;
  } | null>((best, row) => {
    if (row.bestLapSeconds === null) return best;
    if (!best || row.bestLapSeconds < best.bestLapSeconds) {
      return { code: row.code, bestLapSeconds: row.bestLapSeconds };
    }
    return best;
  }, null);

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-racingRedLight">
            {EXTRA_SESSION_SHORT_LABELS[extra.type]} · {label}
          </p>
          <h2 className="mt-0.5 text-sm font-extrabold text-textMain">
            Classement de la séance
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-textMuted">
            <LocalTime iso={extra.startsAtUtc} mode="datetime" />
            <span aria-hidden="true">·</span>
            {result.rows.length} pilotes
          </p>
        </div>

        {record && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-right">
            <span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-amber-300/80">
              Meilleur tour
            </span>
            <span className="font-mono text-base font-black tabular-nums text-amber-200">
              {formatLapSeconds(record.bestLapSeconds)}
            </span>
            <span className="ml-1.5 font-mono text-[10px] font-bold text-textMuted">
              {record.code}
            </span>
          </div>
        )}
      </div>

      {/* Mobile: one compact line per driver, no horizontal scroll. */}
      <ol className="space-y-0.5 sm:hidden">
        {result.rows.map((row) => {
          const isRecord =
            record !== null &&
            row.bestLapSeconds !== null &&
            row.bestLapSeconds === record.bestLapSeconds;
          const gap = formatGapSeconds(row.gapSeconds);
          return (
            <li
              key={row.driverNumber ?? row.code}
              className="rounded-lg px-1 py-1.5 odd:bg-bgMain/60"
            >
              <div className="flex items-center gap-1.5">
                <span className="w-4 shrink-0 text-right font-mono text-[10px] font-bold text-textMuted">
                  {row.position ?? "—"}
                </span>
                <DriverAvatar
                  code={row.code}
                  headshotUrl={row.headshotUrl}
                  teamColorHex={row.teamColorHex}
                  size={20}
                />
                <span className="shrink-0 font-mono text-[11px] font-bold text-textMain">
                  {row.code}
                </span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    isRecord
                      ? "font-black text-amber-200"
                      : "font-bold text-textMain"
                  }`}
                >
                  {formatLapSeconds(row.bestLapSeconds)}
                </span>
                <span className="ml-auto shrink-0 font-mono text-[10px] tabular-nums text-textMuted">
                  {row.laps ?? "—"} tr
                </span>
              </div>

              {(row.compounds.length > 0 || gap !== "—") && (
                <div className="mt-1 flex flex-wrap items-center gap-1 pl-12 pr-1">
                  <CompoundChips compounds={row.compounds} />
                  {gap !== "—" && (
                    <span className="ml-auto font-mono text-[9px] tabular-nums text-textMuted">
                      {gap}
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[500px] border-separate border-spacing-y-0.5">
          <thead>
            <tr className="font-mono text-[9px] uppercase tracking-[0.1em] text-textMuted">
              <th className="px-1 pb-1 text-left font-bold">P</th>
              <th className="px-1 pb-1 text-left font-bold">Pilote</th>
              <th className="px-1 pb-1 text-right font-bold">Meilleur</th>
              <th className="hidden px-1 pb-1 text-right font-bold sm:table-cell">
                Écart
              </th>
              <th className="px-1 pb-1 text-right font-bold">Tours</th>
              <th className="px-1 pb-1 text-left font-bold">Pneus</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row) => {
              const isRecord =
                record !== null &&
                row.bestLapSeconds !== null &&
                row.bestLapSeconds === record.bestLapSeconds;
              return (
                <tr
                  key={row.driverNumber ?? row.code}
                  className="rounded-lg text-[11px] odd:bg-bgMain/60"
                >
                  <td className="rounded-l-lg px-1 py-1 font-mono font-bold text-textMuted">
                    {row.position ?? "—"}
                  </td>
                  <td className="px-1 py-1">
                    <span className="flex items-center gap-1.5">
                      <DriverAvatar
                        code={row.code}
                        headshotUrl={row.headshotUrl}
                        teamColorHex={row.teamColorHex}
                        size={22}
                      />
                      <span className="font-mono font-bold text-textMain">
                        {row.code}
                      </span>
                      <span className="hidden min-w-0 truncate text-textMuted lg:inline">
                        {row.teamName}
                      </span>
                    </span>
                  </td>
                  <td
                    className={`px-1 py-1 text-right font-mono tabular-nums ${
                      isRecord
                        ? "font-black text-amber-200"
                        : "font-bold text-textMain"
                    }`}
                  >
                    {formatLapSeconds(row.bestLapSeconds)}
                  </td>
                  <td className="hidden px-1 py-1 text-right font-mono tabular-nums text-textMuted sm:table-cell">
                    {formatGapSeconds(row.gapSeconds)}
                  </td>
                  <td className="px-1 py-1 text-right font-mono tabular-nums text-textMuted">
                    {row.laps ?? "—"}
                  </td>
                  <td className="rounded-r-lg px-1 py-1">
                    <CompoundChips compounds={row.compounds} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="border-t border-borderSubtle pt-2 font-mono text-[9px] uppercase tracking-[0.1em] text-textMuted/70">
        Source OpenF1 · synchronisé le{" "}
        <LocalTime iso={result.fetchedAtUtc} mode="datetime" />
      </p>
    </section>
  );
}

function CompoundChips({
  compounds,
}: {
  compounds: PracticeCompoundUsage[];
}) {
  if (compounds.length === 0) {
    return <span className="text-[10px] text-textMuted">—</span>;
  }

  return (
    <span className="flex flex-wrap gap-1">
      {compounds.map((usage) => (
        <span
          key={usage.compound}
          title={`${PRACTICE_COMPOUND_LABELS[usage.compound]} · ${usage.laps} tour${usage.laps > 1 ? "s" : ""}`}
          className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.5 font-mono text-[9px] font-bold ${PRACTICE_COMPOUND_CLASSES[usage.compound]}`}
        >
          {PRACTICE_COMPOUND_SHORT[usage.compound]}
          <span className="font-normal opacity-70">{usage.laps}</span>
        </span>
      ))}
    </span>
  );
}
