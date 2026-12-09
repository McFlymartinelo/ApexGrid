"use client";

import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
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

    if (!enabled) {
      // A production service worker may have been registered on the same
      // origin (e.g. Docker on :3000) before switching back to `next dev`.
      // Remove it and its caches so HMR never serves a stale app shell.
      if ("serviceWorker" in navigator) {
        void navigator.serviceWorker
          .getRegistrations()
          .then(async (registrations) => {
            const hadController = Boolean(navigator.serviceWorker.controller);
            await Promise.all(
              registrations.map((registration) => registration.unregister()),
            );
            if (hadController) {
              try {
                if (sessionStorage.getItem("apex-sw-dev-clean") !== "1") {
                  sessionStorage.setItem("apex-sw-dev-clean", "1");
                  window.location.reload();
                }
              } catch {
                window.location.reload();
              }
            }
          })
          .catch(() => {});
      }
      if (typeof caches !== "undefined") {
        void caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((key) => key.startsWith("apex-grid-"))
                .map((key) => caches.delete(key)),
            ),
          )
          .catch(() => {});
      }
      return;
    }

    if (!("serviceWorker" in navigator)) return;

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
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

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
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md md:bottom-4"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 rounded-2xl border border-borderSubtle bg-surface/95 p-2.5 shadow-2xl shadow-black/40 backdrop-blur-md">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-telemetry/30 bg-telemetry/10 text-telemetry">
          {updateReady ? (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[11px] font-extrabold leading-snug text-textMain">
            {updateReady ? "Mise à jour disponible" : "Installer APEX GRID"}
          </p>
          <p className="truncate text-[10px] leading-snug text-textMuted">
            {updateReady
              ? "Recharge pour passer à la dernière version."
              : "Plein écran, rappels et démarrage plus rapide."}
          </p>
        </div>

        <button
          type="button"
          onClick={updateReady ? reloadIntoUpdate : install}
          disabled={busy}
          className="flex min-h-touch shrink-0 items-center gap-1 rounded-lg bg-telemetry px-3 text-[11px] font-extrabold text-bgMain transition hover:bg-[#00b8a6] disabled:opacity-60"
        >
          {updateReady ? "Recharger" : "Installer"}
        </button>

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
