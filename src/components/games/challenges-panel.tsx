"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Swords, Trophy } from "lucide-react";

import {
  answerChallengeAction,
  cancelChallengeAction,
  createChallengeAction,
} from "@/app/(app)/games/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { ChallengeWriteError, ChallengesView } from "@/lib/challenges-service";
import {
  CHALLENGE_MESSAGE_MAX_LENGTH,
  type ChallengeUiState,
} from "@/lib/challenges";

const STATE_META: Record<
  ChallengeUiState,
  { label: string; className: string }
> = {
  AWAITING_YOU: {
    label: "À toi de jouer",
    className: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  },
  AWAITING_THEM: {
    label: "En attente",
    className: "border-borderSubtle bg-bgMain text-textMuted",
  },
  LOCKED: {
    label: "En course",
    className: "border-telemetry/40 bg-telemetry/10 text-telemetry",
  },
  EXPIRED: {
    label: "Expiré",
    className: "border-borderSubtle bg-bgMain text-textMuted",
  },
  WON: {
    label: "Gagné",
    className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
  },
  LOST: {
    label: "Perdu",
    className: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  },
  DRAW: {
    label: "Nul",
    className: "border-borderSubtle bg-bgMain text-textMain",
  },
};

const ERROR_MESSAGES: Record<ChallengeWriteError, string> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi.",
  INVALID_INPUT: "Choisis un adversaire et un pilote.",
  NO_ACTIVE_SEASON: "Aucune saison active.",
  RACE_NOT_FOUND: "Cette course est introuvable.",
  NOT_RACE: "Les défis ne concernent que la course.",
  STATUS_NOT_OPEN: "La course n'est plus ouverte.",
  LOCK_TIME_REACHED: "Trop tard, les défis viennent de fermer.",
  NOT_LEAGUE_MEMBER: "Cet adversaire ne partage pas une de tes ligues.",
  INVALID_DRIVER: "Pilote invalide.",
  SAME_DRIVER: "Ton adversaire a déjà pris ce pilote.",
  ALREADY_EXISTS: "Tu as déjà défié ce joueur sur cette course.",
  TOO_MANY_OPEN_CHALLENGES: "Tu as déjà 5 défis en cours sur cette course.",
  CHALLENGE_NOT_FOUND: "Ce défi n'existe plus.",
  NOT_YOUR_CHALLENGE: "Ce défi ne t'appartient pas.",
  ALREADY_ANSWERED: "Ce défi a déjà reçu une réponse.",
  CANNOT_CANCEL: "Ce défi ne peut plus être annulé.",
  RATE_LIMITED: "Trop d'actions. Réessaie dans une minute.",
  INTERNAL: "Un problème est survenu. Réessaie dans un instant.",
};

function DriverChip({
  driver,
  position,
}: {
  driver: { code: string; fullName: string; teamColorHex: string } | null;
  position?: number | null;
}) {
  if (!driver) {
    return (
      <span className="rounded-lg border border-dashed border-borderSubtle px-2.5 py-1.5 font-mono text-[11px] text-textMuted">
        en attente
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-bgMain px-2.5 py-1.5">
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: driver.teamColorHex }}
        aria-hidden="true"
      />
      <span className="font-mono text-[11px] font-bold text-textMain">
        {driver.code}
      </span>
      {typeof position === "number" && (
        <span className="font-mono text-[10px] text-textMuted">P{position}</span>
      )}
    </span>
  );
}

export function ChallengesPanel({ view }: { view: ChallengesView }) {
  const router = useRouter();
  const [opponentId, setOpponentId] = useState<string | null>(
    view.opponents[0]?.userId ?? null,
  );
  const [driverExternalId, setDriverExternalId] = useState<string>(
    view.drivers[0]?.externalId ?? "",
  );
  const [message, setMessage] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleResult(
    result:
      | { ok: true }
      | { ok: false; error: ChallengeWriteError },
    successText: string,
  ): boolean {
    if (!result.ok) {
      setError(ERROR_MESSAGES[result.error]);
      setToast({ id: Date.now(), tone: "error", text: ERROR_MESSAGES[result.error] });
      return false;
    }
    setError(null);
    setToast({ id: Date.now(), tone: "success", text: successText });
    router.refresh();
    return true;
  }

  async function create() {
    if (!opponentId || !driverExternalId || pending) return;
    setPending("create");
    try {
      const result = await createChallengeAction({
        sessionId: view.sessionId,
        opponentId,
        driverExternalId,
        message: message || null,
      });
      if (handleResult(result, "Défi envoyé.")) setMessage("");
    } finally {
      setPending(null);
    }
  }

  async function answer(challengeId: string) {
    const picked = answers[challengeId];
    if (!picked || pending) return;
    setPending(challengeId);
    try {
      const result = await answerChallengeAction({
        challengeId,
        driverExternalId: picked,
      });
      handleResult(result, "Défi accepté. Bonne course !");
    } finally {
      setPending(null);
    }
  }

  async function cancel(challengeId: string) {
    if (pending) return;
    setPending(challengeId);
    try {
      const result = await cancelChallengeAction({ challengeId });
      handleResult(result, "Défi annulé.");
    } finally {
      setPending(null);
    }
  }

  const received = view.cards.filter((card) => card.direction === "RECEIVED");
  const sent = view.cards.filter((card) => card.direction === "SENT");

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-racingRedLight">
          <Swords className="h-3.5 w-3.5" aria-hidden="true" />
          Défis entre membres
        </h2>
        <span className="flex items-center gap-2 font-mono text-[11px] text-textMuted">
          <span className="text-[10px] uppercase tracking-wider">Bilan</span>
          <span className="text-emerald-300">{view.record.wins} V</span>
          <span className="text-rose-300">{view.record.losses} D</span>
          <span>{view.record.draws} N</span>
        </span>
      </div>

      <p className="text-[11px] leading-relaxed text-textMuted">
        Course {view.round} · {view.grandPrixName}. Choisis un pilote, ton
        adversaire répond avec un autre : le mieux classé gagne le duel.
      </p>

      {!view.canPlay && (
        <p className="flex items-center gap-1.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Défis fermés : les choix sont verrouillés jusqu&apos;aux résultats.
        </p>
      )}

      {received.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[11px] font-bold text-textMain">Reçus</h3>
          {received.map((card) => {
            const meta = STATE_META[card.state];
            const selectable = card.state === "AWAITING_YOU" && view.canPlay;
            return (
              <article
                key={card.id}
                className="space-y-2 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <UserAvatar
                      userId={card.opponent.userId}
                      seed={card.opponent.avatarSeed}
                      color={card.opponent.avatarColor}
                      version={card.opponent.avatarVersion}
                      size={24}
                    />
                    <span className="truncate text-[11px] font-extrabold text-textMain">
                      {card.opponent.displayName}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${meta.className}`}
                  >
                    {meta.label}
                  </span>
                </div>

                {card.message && (
                  <p className="rounded-lg bg-surface px-2.5 py-1.5 text-[11px] italic text-textMuted">
                    « {card.message} »
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-textMuted">
                  <span>Eux</span>
                  <DriverChip driver={card.theirDriver} position={card.theirPosition} />
                  <span className="px-1 font-mono">vs</span>
                  <span>Toi</span>
                  <DriverChip driver={card.myDriver} position={card.myPosition} />
                </div>

                {selectable ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Ton pilote"
                      value={answers[card.id] ?? ""}
                      onChange={(event) =>
                        setAnswers((current) => ({
                          ...current,
                          [card.id]: event.target.value,
                        }))
                      }
                      className="min-h-touch min-w-0 flex-1 rounded-lg border border-borderSubtle bg-surface px-2 text-[11px] text-textMain"
                    >
                      <option value="">Choisis ton pilote…</option>
                      {view.drivers
                        .filter(
                          (driver) => driver.code !== card.theirDriver?.code,
                        )
                        .map((driver) => (
                          <option key={driver.externalId} value={driver.externalId}>
                            {driver.code} · {driver.fullName} ({driver.teamName})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => answer(card.id)}
                      disabled={!answers[card.id] || pending !== null}
                      className="min-h-touch rounded-lg bg-racingRed px-3 text-[11px] font-extrabold text-white transition hover:brightness-110 disabled:opacity-50"
                    >
                      Accepter
                    </button>
                    <button
                      type="button"
                      onClick={() => cancel(card.id)}
                      disabled={pending !== null}
                      className="min-h-touch rounded-lg border border-borderSubtle px-3 text-[11px] font-bold text-textMuted transition hover:text-textMain disabled:opacity-50"
                    >
                      Refuser
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {sent.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-[11px] font-bold text-textMain">Envoyés</h3>
          {sent.map((card) => {
            const meta = STATE_META[card.state];
            const cancellable = card.state === "AWAITING_THEM" && view.canPlay;
            return (
              <article
                key={card.id}
                className="space-y-2 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <UserAvatar
                      userId={card.opponent.userId}
                      seed={card.opponent.avatarSeed}
                      color={card.opponent.avatarColor}
                      version={card.opponent.avatarVersion}
                      size={24}
                    />
                    <span className="truncate text-[11px] font-extrabold text-textMain">
                      {card.opponent.displayName}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${meta.className}`}
                  >
                    {meta.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-textMuted">
                  <span>Toi</span>
                  <DriverChip driver={card.myDriver} position={card.myPosition} />
                  <span className="px-1 font-mono">vs</span>
                  <span>Eux</span>
                  <DriverChip driver={card.theirDriver} position={card.theirPosition} />
                </div>

                {cancellable && (
                  <button
                    type="button"
                    onClick={() => cancel(card.id)}
                    disabled={pending !== null}
                    className="min-h-touch rounded-lg border border-borderSubtle px-3 text-[11px] font-bold text-textMuted transition hover:text-textMain disabled:opacity-50"
                  >
                    Annuler le défi
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {view.cards.length === 0 && (
        <p className="rounded-xl border border-dashed border-borderSubtle px-3 py-3 text-center text-[11px] text-textMuted">
          Aucun défi sur cette course. À toi de lancer le premier.
        </p>
      )}

      {view.canPlay && view.opponents.length === 0 && (
        <p className="rounded-lg border border-borderSubtle bg-bgMain px-3 py-2 text-[11px] text-textMuted">
          Rejoins ou crée une ligue pour défier d&apos;autres joueurs.
        </p>
      )}

      {view.canPlay && view.opponents.length > 0 && (
        <form
          className="space-y-2.5 rounded-xl border border-borderSubtle bg-bgMain px-3 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-bold text-textMain">
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              Nouveau défi
            </h3>
            <span className="font-mono text-[10px] text-textMuted">
              verrouille avec la course
            </span>
          </div>

          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-textMuted">
              Adversaire
            </span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {view.opponents.map((opponent) => {
                const selected = opponent.userId === opponentId;
                return (
                  <button
                    key={opponent.userId}
                    type="button"
                    onClick={() => setOpponentId(opponent.userId)}
                    aria-pressed={selected}
                    className={`flex min-h-touch items-center gap-1.5 rounded-lg border px-2 text-[11px] font-bold transition ${
                      selected
                        ? "border-racingRed/60 bg-racingRed/10 text-textMain"
                        : "border-borderSubtle bg-surface text-textMuted hover:text-textMain"
                    }`}
                  >
                    <UserAvatar
                      userId={opponent.userId}
                      seed={opponent.avatarSeed}
                      color={opponent.avatarColor}
                      version={opponent.avatarVersion}
                      size={20}
                    />
                    <span className="truncate">{opponent.displayName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="challenge-driver"
              className="text-[10px] font-bold uppercase tracking-wider text-textMuted"
            >
              Ton pilote
            </label>
            <select
              id="challenge-driver"
              value={driverExternalId}
              onChange={(event) => setDriverExternalId(event.target.value)}
              className="mt-1 min-h-touch w-full rounded-lg border border-borderSubtle bg-surface px-2 text-[11px] text-textMain"
            >
              {view.drivers.map((driver) => (
                <option key={driver.externalId} value={driver.externalId}>
                  {driver.code} · {driver.fullName} ({driver.teamName})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="challenge-message"
              className="text-[10px] font-bold uppercase tracking-wider text-textMuted"
            >
              Message (optionnel)
            </label>
            <input
              id="challenge-message"
              type="text"
              value={message}
              maxLength={CHALLENGE_MESSAGE_MAX_LENGTH}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Un petit mot pour ton adversaire…"
              className="mt-1 min-h-touch w-full rounded-lg border border-borderSubtle bg-surface px-2 text-[11px] text-textMain placeholder:text-textMuted/70"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending !== null || !opponentId || !driverExternalId}
            className="min-h-touch w-full rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white shadow-lg shadow-racingRed/20 transition hover:brightness-110 disabled:opacity-50"
          >
            {pending === "create" ? "Envoi…" : "Lancer le défi"}
          </button>
        </form>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}
