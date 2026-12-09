"use client";

import { useEffect, useState } from "react";

export function TimezoneLabel() {
  const [timeZone, setTimeZone] = useState<string | null>(null);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, []);

  return (
    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-textMuted">
      UTC → {timeZone ?? "fuseau local"}
    </span>
  );
}
