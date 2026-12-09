import { redirect } from "next/navigation";

import { AppHeader } from "@/components/shell/app-header";
import { BottomNav } from "@/components/shell/bottom-nav";
import { SideNav } from "@/components/shell/side-nav";
import { getCurrentUser } from "@/lib/auth/current-user";
import { adminEmails } from "@/lib/env";
import { devToolsEnabled } from "@/lib/flags";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const showAdmin =
    devToolsEnabled() || adminEmails().has(user.email);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-7xl">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-xs focus:font-bold focus:text-textMain"
      >
        Aller au contenu
      </a>
      <SideNav showAdmin={showAdmin} />
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
        <AppHeader />
        <main
          id="main-content"
          className="bg-telemetry-dots flex-1 min-w-0 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-6"
        >
          <div className="mx-auto w-full max-w-4xl space-y-4">{children}</div>
        </main>
      </div>
      <BottomNav showAdmin={showAdmin} />
    </div>
  );
}
