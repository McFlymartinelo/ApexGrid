import type { SessionStatus, SessionType } from "./domain";

export type CalendarPodiumEntry = {
  driverExternalId: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  headshotUrl: string | null;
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
  /** Jolpica circuitId, used to resolve the F1 track map/stats. */
  circuitExternalId: string | null;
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

export type DriverStandingView = {
  position: number;
  driverExternalId: string;
  code: string;
  number: number | null;
  fullName: string;
  /** Jolpica nationality demonym, e.g. "Dutch". */
  nationality: string | null;
  teamName: string;
  teamColorHex: string;
  headshotUrl: string | null;
  points: string;
  wins: number;
  /** Current-season race podiums (top-3 finishes). */
  podiums: number;
  /** Current-season qualifying poles. */
  poles: number;
  /** Current-season fastest laps. */
  fastestLaps: number;
  /** Current-season race starts. */
  starts: number;
};

export type ConstructorStandingView = {
  position: number;
  /** Jolpica `constructorId` used by the team history endpoint. */
  constructorExternalId: string | null;
  teamName: string;
  teamColorHex: string;
  points: string;
  wins: number;
};

export type StandingsView = {
  /** Last completed round the snapshot belongs to; null when unavailable. */
  round: number | null;
  drivers: DriverStandingView[];
  constructors: ConstructorStandingView[];
};

export type CalendarView = {
  seasonYear: number;
  /** Fingerprint of the data, see `getSeasonVersion`. */
  version: string;
  totalRounds: number;
  past: CalendarGrandPrixView[];
  current: CalendarGrandPrixView[];
  upcoming: CalendarGrandPrixView[];
  standings: StandingsView;
};
