"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  BellRing,
  Loader2,
  Smartphone,
  X,
} from "lucide-react";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) {
    bytes[index] = raw.charCodeAt(index);
  }
  return bytes;
}

type IosNavigator = Navigator & { standalone?: boolean };

export function PushBell({ publicKey }: { publicKey: string | null }) {
  const [open, setOpen] = useState(false);
  const [supported, setSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [ios, setIos] = useState(false);
  const [standalone, setStandalone] = useState(true);
  const closeRef = useRef<() => void>(() => {});

  useEffect(() => {
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as IosNavigator).standalone);
    setIos(isIos);
    setStandalone(isStandalone);
    setSupported(
      "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window,
    );
  }, []);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    navigator.serviceWorker
      .getRegistration("/sw.js")
      .then(async (registration) => {
        const subscription = await registration?.pushManager.getSubscription();
        if (!cancelled) setSubscribed(Boolean(subscription));
      })
      .catch(() => {
        if (!cancelled) setSubscribed(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supported]);

  useEffect(() => {
    closeRef.current = () => {
      if (busy) return;
      setOpen(false);
      setMessage(null);
    };
  }, [busy]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  async function enable() {
    setMessage(null);
    if (!publicKey) {
      setMessage("Les notifications ne sont pas configurées sur ce serveur.");
      return;
    }
    if (ios && !standalone) {
      setMessage(
        "Sur iOS, installe d'abord APEX GRID sur l'écran d'accueil, puis active les notifications depuis l'application installée.",
      );
      return;
    }

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Permission refusée. Tu peux la réactiver dans les réglages du navigateur.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const json = subscription.toJSON();
      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: subscription.endpoint,
          keys: {
            p256dh: json.keys?.p256dh,
            auth: json.keys?.auth,
          },
        }),
      });

      if (!response.ok) {
        throw new Error("Subscription refused by the server.");
      }

      setSubscribed(true);
      setMessage("Notifications activées. Tu recevras un rappel H-45.");
    } catch (error) {
      setMessage(
        `Activation impossible. ${
          error instanceof Error ? error.message : "Réessaie plus tard."
        }`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage("Notifications désactivées sur cet appareil.");
    } catch (error) {
      setMessage(
        `Désactivation impossible. ${
          error instanceof Error ? error.message : "Réessaie plus tard."
        }`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setMessage(null);
        }}
        aria-label="Notifications push"
        title="Notifications push"
        className="relative grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-surface text-textMuted transition hover:text-textMain"
      >
        {subscribed ? (
          <BellRing className="h-5 w-5 text-telemetry" aria-hidden="true" />
        ) : (
          <Bell className="h-5 w-5" aria-hidden="true" />
        )}
        {subscribed && (
          <span
            aria-hidden="true"
            className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-telemetry"
          />
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
            onClick={() => closeRef.current()}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="push-modal-title"
              className="max-h-[calc(100dvh-2rem)] w-full max-w-[380px] overflow-y-auto rounded-3xl border border-borderSubtle bg-surface p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
                  Web Push VAPID
                </span>
                <h2
                  id="push-modal-title"
                  className="mt-0.5 text-base font-extrabold text-textMain"
                >
                  Rappels de verrouillage
                </h2>
              </div>
              <button
                type="button"
                onClick={() => closeRef.current()}
                aria-label="Fermer les notifications"
                className="grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted transition hover:text-textMain"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-textMuted">
              Un rappel unique 30 à 60 minutes avant le verrouillage, si ta
              grille n&apos;est pas encore validée. Aucun autre message.
            </p>

            {!publicKey ? (
              <div className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200">
                <p>
                  Les notifications ne sont pas configurées sur cette instance :
                  le worker ne peut pas envoyer de rappels.
                </p>
                <p className="font-mono text-[10px] leading-relaxed text-amber-200/80">
                  VAPID_PUBLIC_KEY
                  <br />
                  VAPID_PRIVATE_KEY
                  <br />
                  VAPID_SUBJECT
                </p>
                <p>
                  Renseigne ces trois variables dans le <code>.env</code> du
                  serveur, puis redémarre l&apos;application et le worker.
                </p>
              </div>
            ) : !supported ? (
              <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200">
                Ce navigateur ne prend pas en charge les notifications push.
              </p>
            ) : ios && !standalone ? (
              <div className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200">
                <p className="flex items-start gap-2">
                  <Smartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  Sur iPhone/iPad, ajoute d&apos;abord APEX GRID à
                  l&apos;écran d&apos;accueil (iOS 16.4+), puis ouvre
                  l&apos;application installée pour activer les notifications.
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={subscribed ? disable : enable}
                disabled={busy}
                className={`mt-4 flex min-h-touch w-full items-center justify-center gap-2 rounded-xl text-xs font-extrabold transition disabled:opacity-60 ${
                  subscribed
                    ? "border border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/15"
                    : "bg-telemetry text-bgMain hover:bg-[#00b8a6]"
                }`}
              >
                {busy && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {subscribed
                  ? "Désactiver sur cet appareil"
                  : "Activer les notifications"}
              </button>
            )}

            {message && (
              <p
                role="status"
                className="mt-3 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] leading-relaxed text-textMuted"
              >
                {message}
              </p>
            )}
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
