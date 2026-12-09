import Link from "next/link";

export function Brand({
  compact = false,
  href = "/gp",
}: {
  compact?: boolean;
  href?: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-touch items-center gap-2.5 rounded-xl"
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-racingRed text-[11px] font-black tracking-tighter text-white shadow-lg shadow-racingRed/30">
        AG
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-sm font-black tracking-tight text-textMain">
            APEX<span className="text-racingRedLight">GRID</span>
          </span>
          <span className="mt-1 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.16em] text-textMuted">
            Pronostics F1
          </span>
        </span>
      )}
    </Link>
  );
}
