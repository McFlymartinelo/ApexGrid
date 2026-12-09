import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow: string;
  title: string;
  description: string;
  phase?: number;
  right?: ReactNode;
};

export function PageHeader({
  eyebrow,
  title,
  description,
  phase,
  right,
}: PageHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-textMuted">
          {eyebrow}
        </span>
        <h1 className="mt-1 text-xl font-black tracking-tight text-textMain md:text-2xl">
          {title}
        </h1>
        <p className="mt-1 text-xs text-textMuted md:text-sm">{description}</p>
      </div>
      {right !== undefined ? (
        <div className="shrink-0">{right}</div>
      ) : phase !== undefined ? (
        <span className="shrink-0 rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-textMuted">
          Phase {phase}
        </span>
      ) : null}
    </div>
  );
}
