"use client";

import { useEffect, useState } from "react";

type LocalTimeProps = {
  iso: string;
  mode?: "time" | "date" | "numeric" | "datetime";
  className?: string;
};

export function LocalTime({ iso, mode = "time", className }: LocalTimeProps) {
  const [text, setText] = useState("");

  useEffect(() => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return;

    const options: Intl.DateTimeFormatOptions =
      mode === "time"
        ? { hour: "2-digit", minute: "2-digit" }
        : mode === "date"
          ? { weekday: "short", day: "2-digit", month: "short" }
          : mode === "numeric"
            ? { day: "numeric", month: "numeric" }
            : {
                weekday: "short",
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              };
    const formatter = new Intl.DateTimeFormat("fr-FR", options);
    setText(formatter.format(date));
  }, [iso, mode]);

  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {text || "…"}
    </time>
  );
}
