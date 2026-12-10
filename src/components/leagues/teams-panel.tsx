"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ChevronDown,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";

import {
  autoBalanceTeamsAction,
  saveLeagueTeamsAction,
} from "@/app/(app)/leagues/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type {
  LeagueMemberView,
  LeagueTeamsActionError,
  LeagueTeamsView,
  TeamsBalanceProposal,
} from "@/lib/league-types";

const ERROR_MESSAGES: Record<LeagueTeamsActionError, string> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi.",
  INVALID_INPUT: "La composition envoyée est invalide.",
  LEAGUE_NOT_FOUND: "Cette ligue est introuvable.",
  NOT_OWNER: "Seul le propriétaire peut gérer les équipes.",
  SESSION_IN_PROGRESS:
    "Gestion verrouillée pendant une séance en cours (LOCKED/LIVE/PROVISIONAL).",
  UNKNOWN_TEAM: "Une équipe n'appartient pas à cette ligue.",
  RATE_LIMITED: "Trop d'enregistrements. Patiente une minute.",
  EMPTY_NAME: "Une équipe doit avoir un nom de 1 à 48 caractères.",
  DUPLICATE_NAME: "Deux équipes portent le même nom.",
  NO_MEMBERS: "Chaque équipe doit compter au moins un membre.",
  TOO_MANY_MEMBERS: "Une équipe compte 3 membres maximum.",
  UNKNOWN_MEMBER: "Un membre sélectionné n'appartient pas à la ligue.",
  MEMBER_IN_TWO_TEAMS: "Un membre ne peut appartenir qu'à une seule équipe.",
  DUPLICATE_TEAM: "Une équipe apparaît deux fois.",
  TOO_MANY_TEAMS: "50 équipes maximum par ligue.",
  INTERNAL: "Erreur serveur. Réessaie dans un instant.",
};

type Draft = {
  id?: string;
  name: string;
  memberUserIds: (string | null)[];
};

function toDrafts(teams: LeagueTeamsView["teams"]): Draft[] {
  return teams.map((team) => ({
    id: team.id,
    name: team.name,
    memberUserIds: [...team.memberUserIds],
  }));
}

export function TeamsPanel({
  leagueId,
  teams,
}: {
  leagueId: string;
  teams: LeagueTeamsView;
}) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Draft[]>(() => toDrafts(teams.teams));
  const [preview, setPreview] = useState<TeamsBalanceProposal[] | null>(null);
  const [busy, setBusy] = useState<"save" | "preview" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const allMembers = useMemo(() => {
    const byId = new Map<string, LeagueMemberView>();
    for (const team of teams.teams) {
      for (const member of team.members) byId.set(member.userId, member);
    }
    for (const member of teams.unassignedMembers) {
      byId.set(member.userId, member);
    }
    return [...byId.values()].sort((a, b) =>
      a.displayName.localeCompare(b.displayName, "fr", { sensitivity: "base" }),
    );
  }, [teams]);
  const memberById = useMemo(
    () => new Map(allMembers.map((member) => [member.userId, member])),
    [allMembers],
  );

  function updateDraft(index: number, patch: Partial<Draft>) {
    setDrafts((current) =>
      current.map((draft, draftIndex) =>
        draftIndex === index ? { ...draft, ...patch } : draft,
      ),
    );
  }

  function addTeam() {
    setDrafts((current) => [
      ...current,
      { name: `Équipe ${current.length + 1}`, memberUserIds: [] },
    ]);
  }

  function removeTeam(index: number) {
    setDrafts((current) => current.filter((_, draftIndex) => draftIndex !== index));
  }

  function selectMember(teamIndex: number, slotIndex: number, userId: string) {
    setDrafts((current) =>
      current.map((draft, draftIndex) => {
        // One member, one team: remove them from every slot of every team.
        const slots = draft.memberUserIds.map((value) =>
          userId && value === userId ? null : value,
        );

        if (draftIndex === teamIndex) {
          while (slots.length <= slotIndex) slots.push(null);
          slots[slotIndex] = userId || null;

          // A same-team duplicate must not survive in another slot.
          for (let slot = 0; slot < slots.length; slot += 1) {
            if (slot !== slotIndex && userId && slots[slot] === userId) {
              slots[slot] = null;
            }
          }
        }

        return { ...draft, memberUserIds: slots };
      }),
    );
  }

  function applyPreview() {
    if (!preview) return;
    setDrafts(
      preview.map((proposal) => ({
        name: proposal.name,
        memberUserIds: proposal.memberUserIds,
      })),
    );
    setPreview(null);
    setToast({
      id: Date.now(),
      tone: "success",
      text: "Proposition appliquée à l'éditeur. Vérifie puis enregistre.",
    });
  }

  async function handleSave() {
    if (busy) return;
    setError(null);

    const trimmed = drafts.map((draft) => ({
      ...(draft.id ? { id: draft.id } : {}),
      name: draft.name,
      memberUserIds: draft.memberUserIds.filter(
        (value): value is string => Boolean(value),
      ),
    }));

    if (trimmed.some((team) => team.memberUserIds.length === 0)) {
      setError("Chaque équipe doit compter au moins un membre.");
      return;
    }

    setBusy("save");
    const result = await saveLeagueTeamsAction({
      leagueId,
      teams: trimmed,
    });
    setBusy(null);

    if (!result.ok) {
      setError(result.message ?? ERROR_MESSAGES[result.error]);
      return;
    }

    setPreview(null);
    setToast({ id: Date.now(), tone: "success", text: result.message });
    router.refresh();
  }

  async function handlePreview() {
    if (busy) return;
    setError(null);
    setBusy("preview");
    const result = await autoBalanceTeamsAction(leagueId);
    setBusy(null);

    if (!result.ok) {
      setError(result.message ?? ERROR_MESSAGES[result.error]);
      return;
    }
    setPreview(result.proposals);
  }

  return (
    <div className="space-y-3">
      <section className="space-y-2 rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-textMain">
              <Users className="h-4 w-4 text-telemetry" aria-hidden="true" />
              Classement par équipes
            </h2>
            <p className="mt-0.5 max-w-xl text-[11px] leading-relaxed text-textMuted">
              Moyenne des points de tous les membres (un membre sans grille
              compte 0). Le classement est <strong>rétroactif</strong> : la
              composition actuelle est appliquée à toute la saison.
            </p>
          </div>
          {teams.canManage && (
            <button
              type="button"
              onClick={handlePreview}
              disabled={busy !== null}
              className="flex min-h-touch items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/15 disabled:opacity-50"
            >
              {busy === "preview" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              Équilibrer automatiquement
            </button>
          )}
        </div>

        {teams.standings.length === 0 ? (
          <p className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] text-textMuted">
            Aucune équipe constituée pour l&apos;instant.
          </p>
        ) : (
          <div className="divide-y divide-borderSubtle overflow-hidden rounded-xl border border-borderSubtle">
            {teams.standings.map((team) => (
              <details key={team.teamId} className="group">
                <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 bg-bgMain/60 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`w-5 font-mono text-xs font-black ${
                        team.rank === 1 ? "text-amber-400" : "text-textMuted"
                      }`}
                    >
                      {team.rank}
                    </span>
                    <span className="truncate text-xs font-extrabold text-textMain">
                      {team.name}
                    </span>
                    <span className="font-mono text-[11px] text-textMuted">
                      {team.memberCount} membre{team.memberCount > 1 ? "s" : ""}
                    </span>
                  </div>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm font-black text-telemetry">
                      {team.averageOneDecimal} pts
                    </span>
                    <ChevronDown
                      className="h-4 w-4 text-textMuted transition group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </span>
                </summary>
                <div className="space-y-1.5 bg-surface px-3 py-2.5 text-[11px]">
                  <div className="flex items-center justify-between text-textMuted">
                    <span>Total équipe</span>
                    <span className="font-mono font-bold text-textMain">
                      {team.totalPoints} pts
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-textMuted">
                    <span>Dernier FINAL</span>
                    <span className="font-mono font-bold text-textMain">
                      {team.lastFinalPoints} pts
                    </span>
                  </div>
                  <div className="border-t border-borderSubtle pt-1.5">
                    {team.members.map((member) => (
                      <div
                        key={member.userId}
                        className="flex items-center justify-between gap-2 py-0.5"
                      >
                        <span className="truncate text-textMain">
                          {member.displayName}
                          {member.isMe && (
                            <span className="ml-1.5 rounded bg-telemetry/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-telemetry">
                              Moi
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 font-mono text-textMuted">
                          {member.points} pts · {member.sessions} séance
                          {member.sessions > 1 ? "s" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      {preview && (
        <section className="space-y-2 rounded-2xl border border-violet-500/30 bg-violet-500/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-violet-100">
              Proposition d&apos;équilibrage
            </h2>
            <span className="font-mono text-[11px] text-violet-200/80">
              Le mieux classé avec le moins bien classé
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {preview.map((proposal) => (
              <div
                key={proposal.name}
                className="rounded-xl border border-borderSubtle bg-surface px-3 py-2 text-[11px]"
              >
                <span className="font-bold text-textMain">{proposal.name}</span>
                <ul className="mt-1 space-y-0.5 text-textMuted">
                  {proposal.members.map((member) => (
                    <li
                      key={member.userId}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{member.displayName}</span>
                      <span className="font-mono">{member.points} pts</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyPreview}
              className="flex min-h-touch items-center gap-2 rounded-xl bg-violet-500 px-3.5 text-xs font-extrabold text-white transition hover:bg-violet-600"
            >
              Appliquer à l&apos;éditeur
            </button>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="flex min-h-touch items-center gap-2 rounded-xl border border-borderSubtle bg-surface px-3.5 text-xs font-bold text-textMuted transition hover:text-textMain"
            >
              Annuler
            </button>
          </div>
        </section>
      )}

      {teams.canManage ? (
        <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-textMain">
              Gérer les équipes
            </h2>
            <span className="font-mono text-[11px] text-textMuted">
              1 à 3 membres par équipe
            </span>
          </div>

          {drafts.length === 0 && (
            <p className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] text-textMuted">
              Ajoute une première équipe pour commencer.
            </p>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            {drafts.map((draft, teamIndex) => (
              <div
                key={draft.id ?? `new-${teamIndex}`}
                className="space-y-2 rounded-xl border border-borderSubtle bg-bgMain p-3"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    value={draft.name}
                    onChange={(event) =>
                      updateDraft(teamIndex, { name: event.target.value })
                    }
                    maxLength={48}
                    aria-label="Nom de l'équipe"
                    className="min-h-touch min-w-0 flex-1 rounded-lg border border-borderSubtle bg-surface px-2.5 text-xs font-bold text-textMain focus:border-telemetry focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeTeam(teamIndex)}
                    aria-label="Supprimer l'équipe"
                    className="grid min-h-touch w-10 shrink-0 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted transition hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {(draft.memberUserIds.length > 0
                    ? draft.memberUserIds
                    : [null]
                  ).map((memberId, slotIndex) => (
                    <select
                      key={`${draft.id ?? teamIndex}-slot-${slotIndex}`}
                      value={memberId ?? ""}
                      onChange={(event) =>
                        selectMember(teamIndex, slotIndex, event.target.value)
                      }
                      aria-label={`Membre ${slotIndex + 1} de ${draft.name}`}
                      className="min-h-touch w-full rounded-lg border border-borderSubtle bg-surface px-2 text-xs text-textMain focus:border-telemetry focus:outline-none"
                    >
                      <option value="">— membre —</option>
                      {allMembers.map((member) => (
                        <option key={member.userId} value={member.userId}>
                          {member.displayName}
                          {member.isMe ? " (moi)" : ""}
                        </option>
                      ))}
                    </select>
                  ))}
                </div>

                {draft.memberUserIds.filter(Boolean).length < 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(teamIndex, {
                        memberUserIds: [...draft.memberUserIds, null],
                      })
                    }
                    className="flex min-h-touch items-center gap-1.5 rounded-lg border border-borderSubtle bg-surface px-2.5 text-[11px] font-bold text-textMuted transition hover:text-textMain"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Ajouter un membre
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addTeam}
              className="flex min-h-touch items-center gap-1.5 rounded-xl border border-borderSubtle bg-bgMain px-3.5 text-xs font-bold text-textMuted transition hover:text-textMain"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter une équipe
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={busy !== null}
              className="flex min-h-touch items-center gap-2 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
            >
              {busy === "save" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              Enregistrer les équipes
            </button>
          </div>

          <p className="text-[10px] leading-relaxed text-textMuted">
            Toute modification remplace la composition actuelle et recalcule le
            classement de la saison. Un membre ne peut appartenir qu&apos;à une
            seule équipe.
          </p>
        </section>
      ) : (
        <p className="flex items-start gap-2 rounded-2xl border border-borderSubtle bg-surface px-4 py-3 text-[11px] leading-relaxed text-textMuted">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {teams.manageBlockedReason === "NOT_OWNER"
            ? "Seul le propriétaire de la ligue peut créer, renommer, assigner ou supprimer les équipes."
            : "Gestion verrouillée pendant une séance en cours (LOCKED/LIVE/PROVISIONAL). Réessaie entre deux séances."}
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-200"
        >
          {error}
        </p>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
