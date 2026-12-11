import type { DriverStandingView } from "@/lib/calendar-types";

export type DriverSeasonRow = {
  seasonYear: number;
  teamName: string;
  teamColorHex: string;
  position: number;
  points: string;
  wins: number;
};

export type DriverCareer = {
  wins: number;
  titles: number;
  seasons: number;
};

export type CompareDriverStat = {
  driver: DriverStandingView;
  rows: DriverSeasonRow[];
  career: DriverCareer | null;
  loading: boolean;
  error?: string;
};
