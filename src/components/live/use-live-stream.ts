"use client";

import { useEffect, useRef, useState } from "react";

import {
  buildLiveEvents,
  type LiveEventPayload,
} from "@/lib/live/events";
import type { LiveLeaderboardSnapshot } from "@/lib/live/view";

export type LiveConnectionState = "connecting" | "live" | "polling" | "offline";

/**
 * V2 Lot C — SSE client with an automatic 15 s polling fallback.
 * The server sends full `snapshot` updates; `event` messages feed the ticker.
 */
export function useLiveStream(input: {
  sessionId: string;
  leagueId: string;
  initialSnapshot?: LiveLeaderboardSnapshot | null;
}) {
  const [snapshot, setSnapshot] = useState<LiveLeaderboardSnapshot | null>(
    input.initialSnapshot ?? null,
  );
  const [events, setEvents] = useState<LiveEventPayload[]>([]);
  const [connection, setConnection] =
    useState<LiveConnectionState>("connecting");

  const initialRef = useRef(input.initialSnapshot ?? null);

  useEffect(() => {
    const { sessionId, leagueId } = input;
    let stopped = false;
    let es: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let current = initialRef.current;
    let lastVersion = current?.version ?? 0;

    const stopSse = () => {
      es?.close();
      es = null;
    };

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const applySnapshot = (
      next: LiveLeaderboardSnapshot,
      state: LiveConnectionState,
      deriveEvents: boolean,
    ) => {
      if (stopped || next.version < lastVersion) return;
      const diff = deriveEvents && current ? buildLiveEvents(current, next) : [];
      current = next;
      lastVersion = next.version;
      setSnapshot(next);
      setConnection(state);
      if (diff.length > 0) {
        setEvents((previous) => [...diff, ...previous].slice(0, 20));
      }
    };

    const poll = async () => {
      try {
        const response = await fetch(
          `/api/sessions/${sessionId}/live-state?leagueId=${leagueId}`,
          { cache: "no-store" },
        );
        if (!response.ok) {
          if (!stopped) setConnection("offline");
          return;
        }
        const data = (await response.json()) as {
          ok?: boolean;
          snapshot?: LiveLeaderboardSnapshot;
        };
        if (!data.ok || !data.snapshot) {
          if (!stopped) setConnection("offline");
          return;
        }
        applySnapshot(data.snapshot, "polling", true);
      } catch {
        if (!stopped) setConnection("offline");
      }
    };

    const startPolling = () => {
      stopSse();
      stopPolling();
      if (stopped) return;
      setConnection("polling");
      void poll();
      pollTimer = setInterval(() => {
        void poll();
      }, 15_000);
    };

    const startSse = () => {
      if (typeof EventSource === "undefined") {
        startPolling();
        return;
      }
      stopPolling();
      setConnection("connecting");
      es = new EventSource(
        `/api/sessions/${sessionId}/live-stream?leagueId=${leagueId}`,
      );

      es.addEventListener("open", () => {
        if (!stopped) setConnection("live");
      });

      es.addEventListener("snapshot", (event) => {
        try {
          const next = JSON.parse(
            (event as MessageEvent).data,
          ) as LiveLeaderboardSnapshot;
          applySnapshot(next, "live", false);
        } catch {
          // Ignore one malformed frame; the periodic snapshot will repair.
        }
      });

      es.addEventListener("rank_update", (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as {
            members: LiveLeaderboardSnapshot["members"];
          };
          setSnapshot((previous) =>
            previous ? { ...previous, members: payload.members } : previous,
          );
        } catch {
          // Ignore.
        }
      });

      es.addEventListener("event", (event) => {
        try {
          const payload = JSON.parse(
            (event as MessageEvent).data,
          ) as LiveEventPayload;
          setEvents((previous) => [payload, ...previous].slice(0, 20));
        } catch {
          // Ignore.
        }
      });

      // A named stream_error means the server lost LISTEN but keeps polling.
      es.addEventListener("stream_error", () => {
        if (!stopped) setConnection("polling");
      });

      es.addEventListener("error", () => {
        startPolling();
      });
    };

    startSse();

    return () => {
      stopped = true;
      stopSse();
      stopPolling();
    };
  }, [input.sessionId, input.leagueId]);

  return { snapshot, events, connection };
}
