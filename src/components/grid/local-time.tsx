"use client";

import { useEffect, useState } from "react";

type LocalTimeProps = {
  iso: string;
  mode?: "time" | "datetime";
  className?: string;
};

export function LocalTime({ iso, mode = "time", className }: LocalTimeProps) {
  const [text, setText] = useState("");

  useEffect(() => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return;

    const formatter = new Intl.DateTimeFormat(
      "fr-FR",
      mode === "time"
        ? { hour: "2-digit", minute: "2-digit" }
        : {
            weekday: "short",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          },
    );
    setText(formatter.format(date));
  }, [iso, mode]);

  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {text || "…"}
    </time>
  );
}
