import type { ScoreBreakdownLine } from "./scoring";
import type { WeekendOfficialResultView } from "./weekend-types";

const UNCLASSIFIED = {
  DNF: "abandon",
  DNS: "non partant",
  DSQ: "disqualifié",
} as const;

/** Short sentence shown under a predicted driver once the session is scored. */
export function positionResultLabel(
  line: ScoreBreakdownLine | undefined,
  result: WeekendOfficialResultView | null,
): string {
  if (!line) return "";
  switch (line.outcome) {
    case "EXACT_POSITION":
      return "place exacte";
    case "PENDING_RESULT":
      return "en attente";
    case "MISSING_ODDS":
      return "cote manquante";
    case "VOID":
      return "annulé";
    case "NOT_PREDICTED":
      return "non saisi";
    default:
  }

  const entry = result?.classification.find(
    (row) => row.driver.externalId === line.driverExternalId,
  );
  const place = !entry
    ? "manqué"
    : entry.category !== "FINISHER"
      ? UNCLASSIFIED[entry.category]
      : entry.position !== null
        ? `arrivé P${entry.position}`
        : "non classé";
  return line.shieldApplied ? `${place}, bouclier` : place;
}
