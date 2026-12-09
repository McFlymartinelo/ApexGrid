import type { SessionStatus } from "@/lib/domain";

const STYLES: Record<SessionStatus, string> = {
  OPEN: "border-telemetry/30 bg-telemetry/15 text-telemetry",
  LOCKED: "border-amber-500/30 bg-amber-500/15 text-amber-300",
  PROVISIONAL: "border-purple-500/30 bg-purple-500/15 text-purple-300",
  FINAL: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
};

const DOTS: Record<SessionStatus, string> = {
  OPEN: "bg-telemetry",
  LOCKED: "bg-amber-400",
  PROVISIONAL: "bg-purple-400",
  FINAL: "bg-emerald-400",
};

export function StatusBadge({ status }: { status: SessionStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold ${STYLES[status]}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${DOTS[status]}`}
      />
      {status}
    </span>
  );
}

export { DOTS as STATUS_DOT_CLASSES };
