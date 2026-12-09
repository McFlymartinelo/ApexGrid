"use client";

import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallWindow = Window & {
  __apexInstallPrompt?: BeforeInstallPromptEvent;
};

const INSTALL_DISMISS_KEY = "apex-install-dismissed-until";
const INSTALL_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Registers the service worker in installable contexts and surfaces the two
 * PWA actions: install the app, reload onto a new version. Banners use the
 * shared design tokens and never block the page or use native alerts.
 */
export function ServiceWorkerManager() {
  const [updateReady, setUpdateReady] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installDismissed, setInstallDismissed] = useState(true);
  const [busy, setBusy] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    const enabled =
      process.env.NODE_ENV === "production" ||
      process.env.NEXT_PUBLIC_DEV_TOOLS !== "1";
    if (!enabled || !("serviceWorker" in navigator)) return;

    let disposed = false;
    let reloading = false;
    let pendingUpdate = false;

    const onControllerChange = () => {
      if (reloading || !pendingUpdate) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      onControllerChange,
    );

    const markUpdate = (worker: ServiceWorker | null) => {
      if (disposed || !worker) return;
      if (navigator.serviceWorker.controller) {
        pendingUpdate = true;
        setUpdateReady(true);
      }
    };

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker) return;
      if (worker.state === "installed") {
        markUpdate(worker);
        return;
      }
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed") markUpdate(worker);
      });
    };

    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
        });
        if (disposed) return;
        registrationRef.current = registration;
        watchWorker(registration.waiting);
        watchWorker(registration.installing);
        registration.addEventListener("updatefound", () => {
          watchWorker(registration.installing);
        });
      } catch {
        // The app works without a service worker (private browsing, old browser).
      }
    };

    if (document.readyState === "complete") {
      void register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      disposed = true;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
      window.removeEventListener("load", register);
    };
  }, []);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      delete (window as InstallWindow).__apexInstallPrompt;
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    const pending = (window as InstallWindow).__apexInstallPrompt;
    if (pending) setInstallPrompt(pending);

    try {
      const until = Number(localStorage.getItem(INSTALL_DISMISS_KEY) ?? 0);
      setInstallDismissed(Number.isFinite(until) && until > Date.now());
    } catch {
      setInstallDismissed(false);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function dismissInstall() {
    try {
      localStorage.setItem(
        INSTALL_DISMISS_KEY,
        String(Date.now() + INSTALL_DISMISS_MS),
      );
    } catch {
      // Storage can be unavailable; the banner simply reappears next time.
    }
    setInstallDismissed(true);
  }

  async function install() {
    const event = installPrompt;
    if (!event) return;
    setBusy(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome !== "accepted") dismissInstall();
    } finally {
      delete (window as InstallWindow).__apexInstallPrompt;
      setInstallPrompt(null);
      setBusy(false);
    }
  }

  function reloadIntoUpdate() {
    setBusy(true);
    const waiting = registrationRef.current?.waiting;
    if (waiting) {
      waiting.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }

  const showInstall =
    installPrompt !== null && !installDismissed && !updateReady;

  if (!updateReady && !showInstall) return null;

  return (
    <div
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md md:bottom-4"
      aria-live="polite"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-borderSubtle bg-surface/95 p-3 shadow-2xl shadow-black/40 backdrop-blur-md">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-telemetry/30 bg-telemetry/10 text-telemetry">
          {updateReady ? (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold leading-snug text-textMain">
            {updateReady
              ? "Nouvelle version disponible"
              : "Installer APEX GRID"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-textMuted">
            {updateReady
              ? "Recharge pour charger la dernière version de l'application."
              : "Accès plein écran, rappels et démarrage plus rapide."}
          </p>

          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={updateReady ? reloadIntoUpdate : install}
              disabled={busy}
              className="flex min-h-touch items-center gap-1.5 rounded-lg bg-telemetry px-3 text-[11px] font-extrabold text-bgMain transition hover:bg-[#00b8a6] disabled:opacity-60"
            >
              {updateReady ? "Recharger" : "Installer"}
            </button>
            <button
              type="button"
              onClick={updateReady ? () => setUpdateReady(false) : dismissInstall}
              disabled={busy}
              className="flex min-h-touch items-center rounded-lg border border-borderSubtle bg-bgMain px-3 text-[11px] font-bold text-textMuted transition hover:text-textMain disabled:opacity-60"
            >
              Plus tard
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={updateReady ? () => setUpdateReady(false) : dismissInstall}
          aria-label="Fermer"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-textMuted transition hover:bg-surfaceAlt hover:text-textMain"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
