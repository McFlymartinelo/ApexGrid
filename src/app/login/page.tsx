import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { AuthPanel } from "@/components/auth/auth-panel";
import { Brand } from "@/components/shell/brand";
import { getCurrentUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Connexion" };

export default async function LoginPage() {
  const user = await getCurrentUser();

  return (
    <main className="bg-telemetry-dots flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-4">
        <div className="flex justify-center">
          <Brand href={user ? "/gp" : "/login"} />
        </div>

        <AuthPanel
          initialUser={
            user
              ? {
                  displayName: user.displayName,
                  email: user.email,
                  avatarSeed: user.avatarSeed,
                }
              : null
          }
          devCodeInLogs={
            process.env.NODE_ENV !== "production" &&
            !process.env.BREVO_API_KEY?.trim()
          }
        />

        {user && (
          <Link
            href="/gp"
            className="flex min-h-touch items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surface text-[11px] font-bold text-textMuted transition hover:bg-surfaceAlt hover:text-textMain"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Retour à l&apos;application
          </Link>
        )}
      </div>
    </main>
  );
}
