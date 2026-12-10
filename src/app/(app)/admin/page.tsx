import type { Metadata } from "next";
import { LockKeyhole, Settings, ShieldCheck } from "lucide-react";

import { AdminOddsPanel } from "@/components/admin/admin-odds-panel";
import { AdminPaddockPanel } from "@/components/admin/admin-paddock-panel";
import { AdminResultPanel } from "@/components/admin/admin-result-panel";
import { AdminSessionSelect } from "@/components/admin/admin-session-select";
import { AdminSyncPanel } from "@/components/admin/admin-sync-panel";
import { LocalTime } from "@/components/grid/local-time";
import { StatusBadge } from "@/components/grid/status-badge";
import { PageHeader } from "@/components/ui/page-header";
import { getAdminView } from "@/lib/admin";
import { isAdminViewer } from "@/lib/auth/current-user";
import { SESSION_LABELS } from "@/lib/domain";
import { devToolsEnabled } from "@/lib/flags";

export const metadata: Metadata = { title: "Admin" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ session?: string | string[] }>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminPage({ searchParams }: PageProps) {
  const allowed = devToolsEnabled() || (await isAdminViewer());

  if (!allowed) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 05 · Restreinte"
          title="Administration"
          description="Cotes, résultats et passage en FINAL."
        />
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-300">
            <LockKeyhole className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-sm font-extrabold text-amber-100">
            Accès réservé
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-amber-200/80 md:text-xs">
            Cet écran est réservé aux adresses listées dans{" "}
            <code className="font-mono text-amber-200">ADMIN_EMAILS</code>.
            Connecte-toi avec un compte autorisé pour y accéder.
          </p>
        </section>
      </>
    );
  }

  const params = await searchParams;
  const view = await getAdminView(first(params.session));

  if (!view) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 05 · Restreinte"
          title="Administration"
          description="Cotes, résultats et passage en FINAL."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-sm font-extrabold text-textMain">
            Aucune séance à administrer
          </h2>
          <p className="mt-1 text-[11px] text-textMuted">
            Lance le seed ou la synchronisation du calendrier pour créer une
            saison.
          </p>
        </section>
      </>
    );
  }

  const selected = view.selected;

  return (
    <>
      <PageHeader
        eyebrow="Vue 05 · Restreinte"
        title="Administration"
        description="Cotes, résultats et passage en FINAL."
        right={
          <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
            Saison {view.seasonYear}
          </span>
        }
      />

      <AdminSessionSelect
        sessions={view.sessions}
        selectedId={selected.id}
      />

      <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-textMuted">
              Manche {selected.round} · {SESSION_LABELS[selected.type]}
            </span>
            <h2 className="mt-0.5 text-sm font-extrabold text-textMain">
              {selected.grandPrixName}
            </h2>
            <p className="mt-0.5 text-[11px] text-textMuted">
              Verrouillage :{" "}
              <LocalTime
                iso={selected.lockAtUtc}
                mode="datetime"
                className="font-mono"
              />{" "}
              · Cotes : {selected.oddsPublished ? "publiées" : "brouillon"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={selected.effectiveStatus} />
            {selected.effectiveStatus !== selected.status && (
              <span className="font-mono text-[11px] text-amber-300">
                stocké : {selected.status}
              </span>
            )}
          </div>
        </div>
      </section>

      <AdminSyncPanel />

      <AdminOddsPanel
        sessionId={selected.id}
        published={selected.oddsPublished}
        rows={view.oddsRows}
      />

      <AdminResultPanel
        sessionId={selected.id}
        sessionType={selected.type}
        status={selected.status}
        drivers={view.drivers}
        result={view.result}
        scoreCount={view.scoreCount}
      />

      <AdminPaddockPanel
        sessionId={selected.id}
        sessionType={selected.type}
        drivers={view.drivers}
        paddock={view.paddock}
        events={view.result?.events ?? null}
      />

      <section className="flex items-start gap-2 rounded-2xl border border-borderSubtle bg-surface/60 px-4 py-3 text-[11px] leading-relaxed text-textMuted">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-telemetry" aria-hidden="true" />
        <span>
          Les cotes publiées sont immuables. Un résultat manuel remplace la
          récupération Jolpica et sert de référence jusqu&apos;à la prochaine
          correction admin. Un passage en FINAL n&apos;est plus recalculé
          automatiquement : utilise « Rouvrir et recalculer » pour appliquer
          une pénalité tardive.
        </span>
      </section>
    </>
  );
}
