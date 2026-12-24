"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "error" | "info";

export type ToastMessage = {
  id: number;
  tone: ToastTone;
  text: string;
};

const STYLES: Record<ToastTone, string> = {
  success: "border-emerald-500/40 bg-emerald-500/15 text-emerald-100",
  error: "border-rose-500/40 bg-rose-500/15 text-rose-100",
  info: "border-telemetry/40 bg-telemetry/15 text-teal-100",
};

export function Toast({
  message,
  onClose,
}: {
  message: ToastMessage | null;
  onClose: () => void;
}) {
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => closeRef.current(), 4000);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;

  const Icon =
    message.tone === "error"
      ? AlertTriangle
      : message.tone === "success"
        ? CheckCircle2
        : Info;

  return (
    <div
      role={message.tone === "error" ? "alert" : "status"}
      className={`fixed bottom-[var(--toast-bottom,6rem)] left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 items-start gap-2 rounded-xl border px-3.5 py-3 text-[11px] font-medium shadow-2xl backdrop-blur-md md:bottom-[var(--toast-bottom-md,2rem)] ${STYLES[message.tone]}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 leading-relaxed">{message.text}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fermer la notification"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-md hover:bg-white/10"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
