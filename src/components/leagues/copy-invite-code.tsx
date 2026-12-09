"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

import { Toast, type ToastMessage } from "@/components/ui/toast";

function legacyCopy(value: string): boolean {
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  return ok;
}

export function CopyInviteCode({ code }: { code: string }) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function handleCopy() {
    let ok = false;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(code);
        ok = true;
      } else {
        ok = legacyCopy(code);
      }
    } catch {
      ok = legacyCopy(code);
    }

    setCopied(ok);
    setToast({
      id: Date.now(),
      tone: ok ? "success" : "error",
      text: ok
        ? `Code d'invitation ${code} copié.`
        : `Copie impossible. Le code est ${code}.`,
    });

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copier le code d'invitation ${code}`}
        className="flex min-h-touch shrink-0 items-center gap-2 rounded-xl border border-borderSubtle bg-surface px-3 text-[11px] font-bold text-textMain transition hover:border-telemetry"
      >
        <span className="font-mono">
          Code : <strong>{code}</strong>
        </span>
        {copied ? (
          <Check className="h-3.5 w-3.5 text-telemetry" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5 text-textMuted" aria-hidden="true" />
        )}
      </button>
      <Toast message={toast} onClose={() => setToast(null)} />
    </>
  );
}
