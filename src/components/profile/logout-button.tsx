"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surface px-4 text-xs font-extrabold text-textMain transition hover:bg-surfaceAlt disabled:opacity-60"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      Se déconnecter
    </button>
  );
}
