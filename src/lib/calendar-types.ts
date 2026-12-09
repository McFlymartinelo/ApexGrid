import type { SessionStatus, SessionType } from "./domain";

export type CalendarPodiumEntry = {
  driverExternalId: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  position: 1 | 2 | 3;
};

export type CalendarSessionView = {
  id: string;
  type: SessionType;
  label: string;
  startsAtUtc: string;
  status: SessionStatus;
  canPredict: boolean;
};

export type CalendarGrandPrixView = {
  id: string;
  round: number;
  name: string;
  circuitName: string;
  country: string;
  timezone: string;
  raceStartsAtUtc: string;
  firstSessionAtUtc: string;
  lastSessionAtUtc: string;
  status: SessionStatus;
  sessions: CalendarSessionView[];
  points: number | null;
  provisional: boolean;
  podium: CalendarPodiumEntry[];
};

export type CalendarView = {
  seasonYear: number;
  totalRounds: number;
  past: CalendarGrandPrixView[];
  current: CalendarGrandPrixView[];
  upcoming: CalendarGrandPrixView[];
};
