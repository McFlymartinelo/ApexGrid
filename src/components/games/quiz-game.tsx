"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, RotateCcw, XCircle, Zap } from "lucide-react";

export type QuizDriver = {
  externalId: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
};

type Question = {
  id: string;
  prompt: string;
  options: string[];
  answer: string;
};

const QUESTION_COUNT = 5;
const BEST_SCORE_KEY = "apex-grid:quiz-best";

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function buildQuestions(drivers: readonly QuizDriver[]): Question[] {
  const teams = [...new Set(drivers.map((driver) => driver.teamName))];
  const pool = shuffle(drivers).slice(0, QUESTION_COUNT);

  return pool.map((driver, index) => {
    const askTeam = teams.length >= 4 && (index % 2 === 0 || drivers.length < 4);

    if (askTeam) {
      const wrong = shuffle(teams.filter((team) => team !== driver.teamName)).slice(
        0,
        3,
      );
      return {
        id: `${driver.externalId}-team`,
        prompt: `Quelle écurie pilote ${driver.fullName} ?`,
        options: shuffle([driver.teamName, ...wrong]),
        answer: driver.teamName,
      };
    }

    const wrong = shuffle(
      drivers.filter((other) => other.code !== driver.code),
    )
      .slice(0, 3)
      .map((other) => other.code);
    return {
      id: `${driver.externalId}-code`,
      prompt: `Quel est le code FIA de ${driver.fullName} ?`,
      options: shuffle([driver.code, ...wrong]),
      answer: driver.code,
    };
  });
}

export function QuizGame({ drivers }: { drivers: readonly QuizDriver[] }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [best, setBest] = useState<number | null>(null);

  const available =
    drivers.length >= 4 &&
    new Set(drivers.map((driver) => driver.teamName)).size >= 4;

  useEffect(() => {
    const stored = window.localStorage.getItem(BEST_SCORE_KEY);
    const parsed = stored === null ? Number.NaN : Number.parseInt(stored, 10);
    if (Number.isInteger(parsed) && parsed >= 0) setBest(parsed);
  }, []);

  const finished = questions !== null && index >= questions.length;

  useEffect(() => {
    if (!finished) return;
    setBest((current) => {
      const next = current === null ? score : Math.max(current, score);
      window.localStorage.setItem(BEST_SCORE_KEY, String(next));
      return next;
    });
  }, [finished, score]);

  function start() {
    setQuestions(buildQuestions(drivers));
    setIndex(0);
    setScore(0);
    setPicked(null);
  }

  function answer(option: string) {
    if (picked !== null || !questions) return;
    setPicked(option);
    if (option === questions[index]!.answer) setScore((value) => value + 1);
  }

  function next() {
    setPicked(null);
    setIndex((value) => value + 1);
  }

  const question = questions?.[index] ?? null;

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-amber-200">
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          Quiz éclair
        </h2>
        <span className="font-mono text-[11px] text-textMuted">
          {best === null ? "Sans impact sur tes points" : `Record : ${best}/${QUESTION_COUNT}`}
        </span>
      </div>

      {!available ? (
        <p className="text-[11px] text-textMuted">
          Le quiz sera disponible dès que les pilotes de la saison seront
          synchronisés.
        </p>
      ) : questions === null ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-borderSubtle bg-bgMain px-3 py-3">
          <p className="text-[11px] leading-relaxed text-textMuted">
            {QUESTION_COUNT} questions sur les pilotes et les écuries de la
            saison. Aucun point de championnat en jeu.
          </p>
          <button
            type="button"
            onClick={start}
            className="min-h-touch shrink-0 rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white shadow-lg shadow-racingRed/20 transition hover:brightness-110"
          >
            Jouer
          </button>
        </div>
      ) : finished ? (
        <div className="space-y-2 rounded-xl border border-borderSubtle bg-bgMain px-3 py-3">
          <p className="text-sm font-extrabold text-textMain">
            {score}/{QUESTION_COUNT} bonnes réponses
          </p>
          <p className="text-[11px] text-textMuted">
            {score === QUESTION_COUNT
              ? "Sans faute. Tu connais ton paddock."
              : score >= 3
                ? "Solide. Encore un tour pour le sans-faute."
                : "Le paddock te réserve encore quelques surprises."}
          </p>
          <button
            type="button"
            onClick={start}
            className="flex min-h-touch items-center gap-1.5 rounded-xl border border-borderSubtle bg-surface px-3 text-xs font-bold text-textMain transition hover:bg-surfaceAlt"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Rejouer
          </button>
        </div>
      ) : question ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between font-mono text-[11px] text-textMuted">
            <span>
              Question {index + 1}/{questions.length}
            </span>
            <span className="text-telemetry">{score} pt</span>
          </div>
          <div className="h-1 overflow-hidden rounded-full bg-bgMain">
            <div
              className="h-full rounded-full bg-amber-400 transition-all"
              style={{ width: `${(index / questions.length) * 100}%` }}
            />
          </div>
          <p className="text-sm font-extrabold text-textMain">{question.prompt}</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {question.options.map((option) => {
              const isAnswer = option === question.answer;
              const isPicked = option === picked;
              const revealed = picked !== null;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => answer(option)}
                  disabled={revealed}
                  className={`flex min-h-touch items-center justify-between gap-2 rounded-xl border px-3 text-left text-[11px] font-bold transition disabled:opacity-90 ${
                    revealed && isAnswer
                      ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-200"
                      : revealed && isPicked
                        ? "border-rose-500/50 bg-rose-500/10 text-rose-200"
                        : "border-borderSubtle bg-bgMain text-textMain hover:border-textMuted/40"
                  }`}
                >
                  <span className="truncate">{option}</span>
                  {revealed && isAnswer ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : revealed && isPicked ? (
                    <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
          {picked !== null && (
            <button
              type="button"
              onClick={next}
              className="min-h-touch w-full rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white transition hover:brightness-110"
            >
              {index + 1 >= questions.length ? "Voir mon score" : "Question suivante"}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
