import type { SessionStatus } from "./domain";

/** Statuses as players read them. */
export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  OPEN: "Ouvert",
  LOCKED: "Fermé",
  LIVE: "En direct",
  PROVISIONAL: "Provisoire",
  FINAL: "Définitif",
};

/** Why the grid cannot be edited, and what happens next. */
export function closedGridMessage(input: {
  status: SessionStatus;
  oddsPublished: boolean;
  hasPrediction: boolean;
  hasResult: boolean;
  /** The player was still editing when the session closed. */
  unsavedChanges: boolean;
}): { title: string; text: string } {
  if (!input.oddsPublished && !input.hasResult) {
    return {
      title: "Bientôt ouvert.",
      text: "Tu pourras faire ta grille dès que les cotes seront publiées.",
    };
  }
  if (input.hasResult && input.status === "FINAL") {
    return {
      title: "Résultat définitif.",
      text: input.hasPrediction
        ? "Tes points ne changeront plus."
        : "Tu n'avais pas de grille pour cette séance.",
    };
  }
  if (input.hasResult) {
    return {
      title: "Résultat provisoire.",
      text: input.hasPrediction
        ? "Tes points peuvent encore changer, par exemple après une pénalité."
        : "Tu n'avais pas de grille pour cette séance.",
    };
  }

  const title =
    input.status === "LIVE"
      ? "C'est parti !"
      : input.status === "PROVISIONAL" || input.status === "FINAL"
        ? "Séance terminée."
        : "Pronostics fermés.";
  const grid = input.unsavedChanges
    ? input.hasPrediction
      ? "Tes derniers changements sont arrivés trop tard, ta grille enregistrée est conservée."
      : "Ta grille n'a pas été enregistrée à temps."
    : input.hasPrediction
      ? "Ta grille est bien enregistrée."
      : "Tu n'as pas de grille pour cette séance.";
  return { title, text: `${grid} Le résultat s'affichera ici tout seul.` };
}
