import Link from "next/link";
import { UserRound } from "lucide-react";

import { getCurrentUser } from "@/lib/auth/current-user";
import { UserAvatar } from "@/components/ui/user-avatar";
import { PushBell } from "@/components/push/push-bell";
import { Brand } from "./brand";
import { TimezoneLabel } from "./timezone-label";

export async function AppHeader() {
  const user = await getCurrentUser();
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;

  return (
    <header className="sticky top-0 z-20 border-b border-borderSubtle bg-bgMain/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-3 px-4 md:px-8">
        <div className="flex items-center gap-3">
          <div className="md:hidden">
            <Brand />
          </div>
          <div className="hidden flex-col leading-tight md:flex">
            <span className="text-xs font-extrabold text-textMain">
              APEX GRID
            </span>
            <TimezoneLabel />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden flex-col items-end leading-tight sm:flex md:hidden">
            <span className="text-[11px] font-mono uppercase text-textMuted">
              Fuseau
            </span>
            <TimezoneLabel />
          </div>

          <PushBell publicKey={vapidPublicKey} />

          <Link
            href={user ? "/profile" : "/login"}
            className="flex h-11 max-w-[190px] items-center gap-2 rounded-xl border border-borderSubtle bg-surface px-3 transition hover:bg-surfaceAlt max-[380px]:w-11 max-[380px]:max-w-[44px] max-[380px]:justify-center max-[380px]:px-0"
          >
            {user ? (
              <UserAvatar
                userId={user.id}
                seed={user.avatarSeed}
                color={user.avatarColor}
                version={user.avatarVersion}
                size={24}
              />
            ) : (
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-tr from-racingRed to-orange-500 text-white">
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0 text-left leading-none max-[380px]:hidden">
              <span className="block font-mono text-[11px] uppercase text-textMuted">
                {user ? "Compte" : "Session"}
              </span>
              <span className="mt-0.5 block truncate text-[11px] font-extrabold text-textMain">
                {user ? user.displayName : "Connexion"}
              </span>
            </span>
          </Link>
        </div>
      </div>
    </header>
  );
}
