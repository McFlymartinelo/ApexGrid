import { Database, FileCode2, Radio, ShieldCheck } from "lucide-react";

const FOUNDATIONS = [
  {
    icon: Database,
    title: "Schéma PostgreSQL",
    detail: "15 tables, index et contraintes d'intégrité, migrations Drizzle.",
  },
  {
    icon: FileCode2,
    title: "Seed de développement",
    detail: "Saison de test, 3 GP, séances, 20 pilotes et cotes générées.",
  },
  {
    icon: Radio,
    title: "Client Jolpica",
    detail: "Écarts et formats documentés dans docs/jolpica-notes.md.",
  },
  {
    icon: ShieldCheck,
    title: "Socle Docker arm64",
    detail: "Services app, worker et db en multi-stage node:slim.",
  },
];

export function FoundationStrip() {
  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface/60 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-textMuted">
          Socle Phase 1
        </h2>
        <span className="rounded-full border border-telemetry/30 bg-telemetry/10 px-2 py-0.5 font-mono text-[11px] font-bold text-telemetry">
          En place
        </span>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {FOUNDATIONS.map(({ icon: Icon, title, detail }) => (
          <div
            key={title}
            className="flex items-start gap-2.5 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5"
          >
            <Icon
              className="mt-0.5 h-4 w-4 shrink-0 text-textMuted"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <span className="block text-[11px] font-bold text-textMain">
                {title}
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-textMuted">
                {detail}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
