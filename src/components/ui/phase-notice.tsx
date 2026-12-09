import type { LucideIcon } from "lucide-react";

type PhaseNoticeProps = {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  items: readonly string[];
  footnote?: string;
};

/**
 * Deliberate empty state of Phase 1: pages exist, navigation works, and each
 * screen names the phase that will fill it. No mock data is rendered.
 */
export function PhaseNotice({
  icon: Icon,
  eyebrow,
  title,
  description,
  items,
  footnote,
}: PhaseNoticeProps) {
  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface p-4 md:p-5">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-telemetry/30 bg-telemetry/10 text-telemetry">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
            {eyebrow}
          </span>
          <h2 className="mt-1 text-sm font-extrabold text-textMain md:text-base">
            {title}
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted md:text-xs">
            {description}
          </p>
        </div>
      </div>

      <ul className="mt-4 space-y-2 border-t border-borderSubtle pt-4">
        {items.map((item) => (
          <li
            key={item}
            className="flex items-start gap-2.5 text-[11px] leading-relaxed text-textMuted md:text-xs"
          >
            <span
              aria-hidden="true"
              className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-telemetry"
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      {footnote && (
        <p className="mt-4 rounded-lg border border-borderSubtle bg-bgMain px-3 py-2 font-mono text-[11px] leading-relaxed text-textMuted">
          {footnote}
        </p>
      )}
    </section>
  );
}
