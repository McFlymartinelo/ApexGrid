import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, SearchX } from "lucide-react";

import { Brand } from "@/components/shell/brand";

export const metadata: Metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <main className="bg-telemetry-dots flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-4">
        <div className="flex justify-center">
          <Brand href="/gp" />
        </div>

        <section className="rounded-2xl border border-borderSubtle bg-surface p-5 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-borderSubtle bg-bgMain text-textMuted">
            <SearchX className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
            Erreur 404
          </p>
          <h1 className="mt-1 text-base font-extrabold text-textMain">
            Page introuvable
          </h1>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted md:text-xs">
            Cette adresse n&apos;existe pas ou a changé. Retourne au week-end en
            cours pour reprendre tes pronostics.
          </p>
          <Link
            href="/gp"
            className="mt-4 flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white transition hover:bg-[#c00500]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Retour à l&apos;application
          </Link>
        </section>
      </div>
    </main>
  );
}
