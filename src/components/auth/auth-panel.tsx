"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  PlusSquare,
  Share,
  ShieldCheck,
  UserRound,
} from "lucide-react";

type Viewer = {
  displayName: string;
  email: string;
  avatarSeed: string;
};

type Step = "email" | "code" | "signup";
type Tab = "login" | "pwa";
type Message = { tone: "error" | "info" | "success"; text: string };

const GENERIC_ERROR = "Une erreur est survenue. Réessaie dans un instant.";

const ERROR_MESSAGES: Record<string, string> = {
  RATE_LIMITED:
    "Trop de demandes. Patiente un peu avant de réessayer.",
  CODE_INVALID: "Code incorrect. Vérifie les 6 chiffres reçus.",
  CODE_EXPIRED: "Ce code a expiré. Demande-en un nouveau.",
  TOO_MANY_ATTEMPTS:
    "5 tentatives atteintes. Demande un nouveau code pour continuer.",
  SEND_FAILED:
    "L'envoi de l'e-mail a échoué. Réessaie dans un instant.",
  INVALID_TICKET:
    "La vérification a expiré. Recommence depuis l'adresse e-mail.",
  INVITE_INVALID:
    "Code d'invitation incorrect. Vérifie-le auprès de la personne qui t'invite.",
  INVALID_DISPLAY_NAME: "Choisis un nom entre 2 et 32 caractères.",
  INVALID_INPUT: "Vérifie les informations saisies.",
  FORBIDDEN_ORIGIN: "Requête refusée. Recharge la page et réessaie.",
  INTERNAL: GENERIC_ERROR,
};

function friendlyError(code: unknown, retryAfter?: number): string {
  if (typeof code !== "string") return GENERIC_ERROR;
  if (code === "RATE_LIMITED" && typeof retryAfter === "number") {
    const wait = retryAfter >= 60 ? `${Math.ceil(retryAfter / 60)} min` : `${retryAfter} s`;
    return `Trop de demandes. Réessaie dans ${wait}.`;
  }
  return ERROR_MESSAGES[code] ?? GENERIC_ERROR;
}

async function postJson(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { response, data };
}

export function AuthPanel({
  initialUser,
  devCodeInLogs,
}: {
  initialUser: Viewer | null;
  devCodeInLogs: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("login");
  const [user, setUser] = useState<Viewer | null>(initialUser);
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);
  const [inviteRequired, setInviteRequired] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function requestCode(targetEmail: string) {
    setBusy(true);
    setMessage(null);

    const { response, data } = await postJson("/api/auth/request-code", {
      email: targetEmail,
    });

    setBusy(false);

    if (!response.ok) {
      setMessage({
        tone: "error",
        text: friendlyError(
          data.error,
          typeof data.retryAfterSeconds === "number"
            ? data.retryAfterSeconds
            : undefined,
        ),
      });
      return;
    }

    setEmail(targetEmail.trim().toLowerCase());
    setStep("code");
    setCode("");
    setResendIn(30);
    setMessage({
      tone: "info",
      text: "Si cette adresse est valide, un code à 6 chiffres vient d'être envoyé. Il expire dans 10 minutes.",
    });
  }

  async function handleEmailSubmit(event: React.FormEvent) {
    event.preventDefault();
    const target = email.trim();
    if (!target.includes("@")) {
      setMessage({ tone: "error", text: "Saisis une adresse e-mail valide." });
      return;
    }
    await requestCode(target);
  }

  async function handleCodeSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (code.length !== 6) {
      setMessage({ tone: "error", text: "Le code contient 6 chiffres." });
      return;
    }

    setBusy(true);
    setMessage(null);
    const { response, data } = await postJson("/api/auth/verify-code", {
      email,
      code,
    });
    setBusy(false);

    if (!response.ok) {
      setMessage({
        tone: "error",
        text: friendlyError(
          data.error,
          typeof data.retryAfterSeconds === "number"
            ? data.retryAfterSeconds
            : undefined,
        ),
      });
      return;
    }

    if (data.status === "signup" && typeof data.ticket === "string") {
      setTicket(data.ticket);
      setInviteRequired(data.inviteRequired === true);
      setStep("signup");
      setMessage({
        tone: "success",
        text: "Adresse vérifiée. Plus qu'une étape pour créer ton compte.",
      });
      return;
    }

    router.replace("/gp");
    router.refresh();
  }

  async function handleSignupSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!ticket) {
      setStep("email");
      return;
    }

    setBusy(true);
    setMessage(null);
    const { response, data } = await postJson("/api/auth/signup", {
      ticket,
      displayName,
      ...(inviteRequired ? { inviteCode } : {}),
    });
    setBusy(false);

    if (!response.ok) {
      setMessage({
        tone: "error",
        text: friendlyError(data.error),
      });
      if (data.error === "INVALID_TICKET") {
        setStep("email");
        setTicket(null);
      }
      return;
    }

    router.replace("/gp");
    router.refresh();
  }

  async function handleLogout() {
    setBusy(true);
    await postJson("/api/auth/logout", {});
    setBusy(false);
    setUser(null);
    setStep("email");
    setEmail("");
    setCode("");
    setDisplayName("");
    setInviteCode("");
    setTicket(null);
    setMessage({ tone: "success", text: "Tu es déconnecté." });
    router.refresh();
  }

  function backToEmail() {
    setStep("email");
    setCode("");
    setTicket(null);
    setMessage(null);
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-borderSubtle bg-surface">
      <div
        role="tablist"
        aria-label="Connexion et installation"
        className="grid grid-cols-2 border-b border-borderSubtle bg-bgMain"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "login"}
          aria-controls="auth-panel-login"
          onClick={() => setTab("login")}
          className={`min-h-touch text-xs font-extrabold transition ${
            tab === "login"
              ? "border-b-2 border-racingRed text-white"
              : "border-b-2 border-transparent text-textMuted hover:text-textMain"
          }`}
        >
          Connexion
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "pwa"}
          aria-controls="auth-panel-pwa"
          onClick={() => setTab("pwa")}
          className={`min-h-touch text-xs font-extrabold transition ${
            tab === "pwa"
              ? "border-b-2 border-telemetry text-white"
              : "border-b-2 border-transparent text-textMuted hover:text-textMain"
          }`}
        >
          PWA & iOS
        </button>
      </div>

      {tab === "login" ? (
        <div
          id="auth-panel-login"
          role="tabpanel"
          className="space-y-4 p-5"
        >
          {user ? (
            <AccountView
              user={user}
              busy={busy}
              onLogout={handleLogout}
            />
          ) : (
            <>
              <div>
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
                  {step === "signup"
                    ? "Nouveau compte"
                    : "Authentification sans mot de passe"}
                </span>
                <h1 className="mt-1 text-lg font-black tracking-tight text-textMain">
                  {step === "email" && "Connexion par code"}
                  {step === "code" && "Vérifie ton code"}
                  {step === "signup" && "Choisis ton nom"}
                </h1>
                <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
                  {step === "email" &&
                    "Un code à 6 chiffres, valable 10 minutes, sans magic link : le parcours reste dans la PWA."}
                  {step === "code" &&
                    `Code envoyé à ${email}. 5 tentatives maximum.`}
                  {step === "signup" &&
                    "Ce nom sera visible par les membres de tes ligues."}
                </p>
              </div>

              {step === "email" && (
                <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                  <label
                    htmlFor="auth-email"
                    className="block text-[11px] font-bold text-textMain"
                  >
                    Adresse e-mail
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      placeholder="ton@email.fr"
                      className="min-h-touch w-full rounded-xl border border-borderSubtle bg-bgMain pl-9 pr-3 text-xs text-textMain placeholder:text-textMuted focus:border-telemetry focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-60"
                  >
                    {busy && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    Recevoir mon code
                  </button>
                  {devCodeInLogs && (
                    <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 font-mono text-[11px] leading-relaxed text-amber-200/80">
                      Mode développement : Brevo n&apos;est pas configuré, le
                      code est écrit dans les logs du serveur.
                    </p>
                  )}
                </form>
              )}

              {step === "code" && (
                <form onSubmit={handleCodeSubmit} className="space-y-2.5">
                  <label
                    htmlFor="auth-code"
                    className="block text-[11px] font-bold text-textMain"
                  >
                    Code à 6 chiffres
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoFocus
                      maxLength={6}
                      pattern="[0-9]{6}"
                      value={code}
                      onChange={(event) =>
                        setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                      }
                      placeholder="000000"
                      className="min-h-touch w-full rounded-xl border border-borderSubtle bg-bgMain pl-9 pr-3 text-center font-mono text-lg font-black tracking-[0.35em] text-telemetry placeholder:text-textMuted/40 focus:border-telemetry focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-telemetry text-xs font-extrabold text-bgMain transition hover:bg-[#00b8a6] disabled:opacity-50"
                  >
                    {busy && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    Valider le code
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={backToEmail}
                      className="min-h-touch text-[11px] font-bold text-textMuted transition hover:text-textMain"
                    >
                      Changer d&apos;adresse
                    </button>
                    <button
                      type="button"
                      disabled={busy || resendIn > 0}
                      onClick={() => requestCode(email)}
                      className="min-h-touch text-[11px] font-bold text-telemetry transition disabled:text-textMuted"
                    >
                      {resendIn > 0
                        ? `Renvoyer dans ${resendIn} s`
                        : "Renvoyer le code"}
                    </button>
                  </div>
                </form>
              )}

              {step === "signup" && (
                <form onSubmit={handleSignupSubmit} className="space-y-2.5">
                  <label
                    htmlFor="auth-display-name"
                    className="block text-[11px] font-bold text-textMain"
                  >
                    Nom affiché
                  </label>
                  <div className="relative">
                    <UserRound
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-display-name"
                      type="text"
                      autoComplete="nickname"
                      autoFocus
                      required
                      minLength={2}
                      maxLength={32}
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      placeholder="Ex : Florian"
                      className="min-h-touch w-full rounded-xl border border-borderSubtle bg-bgMain pl-9 pr-3 text-xs text-textMain placeholder:text-textMuted focus:border-telemetry focus:outline-none"
                    />
                  </div>
                  {inviteRequired && (
                    <>
                      <label
                        htmlFor="auth-invite-code"
                        className="block text-[11px] font-bold text-textMain"
                      >
                        Code d&apos;invitation
                      </label>
                      <div className="relative">
                        <KeyRound
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-invite-code"
                          type="text"
                          autoComplete="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          required
                          maxLength={100}
                          aria-describedby="auth-invite-hint"
                          value={inviteCode}
                          onChange={(event) =>
                            setInviteCode(event.target.value)
                          }
                          className="min-h-touch w-full rounded-xl border border-borderSubtle bg-bgMain pl-9 pr-3 text-xs text-textMain placeholder:text-textMuted focus:border-telemetry focus:outline-none"
                        />
                      </div>
                      <p
                        id="auth-invite-hint"
                        className="text-[11px] leading-relaxed text-textMuted"
                      >
                        Demande-le à la personne qui t&apos;invite. Ce
                        n&apos;est pas le code d&apos;une ligue.
                      </p>
                    </>
                  )}
                  <button
                    type="submit"
                    disabled={
                      busy ||
                      displayName.trim().length < 2 ||
                      (inviteRequired && !inviteCode.trim())
                    }
                    className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-60"
                  >
                    {busy && (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    )}
                    Créer mon compte
                  </button>
                </form>
              )}

              <MessageBanner message={message} />
            </>
          )}
        </div>
      ) : (
        <div id="auth-panel-pwa" role="tabpanel" className="p-5">
          <PwaInstallGuide onBack={() => setTab("login")} />
        </div>
      )}
    </section>
  );
}

function AccountView({
  user,
  busy,
  onLogout,
}: {
  user: Viewer;
  busy: boolean;
  onLogout: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-tr from-racingRed to-orange-500 text-sm font-black text-white">
          {user.avatarSeed.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
            Session active
          </span>
          <h1 className="truncate text-lg font-black tracking-tight text-textMain">
            {user.displayName}
          </h1>
          <p className="truncate text-[11px] text-textMuted">{user.email}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] text-textMuted">
        <ShieldCheck className="h-4 w-4 shrink-0 text-telemetry" aria-hidden="true" />
        Tu restes connecté pendant 30 jours sur cet appareil.
      </div>

      <Link
        href="/gp"
        className="flex min-h-touch items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500]"
      >
        Aller à l&apos;application
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>

      <button
        type="button"
        onClick={onLogout}
        disabled={busy}
        className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs font-bold text-rose-300 transition hover:bg-rose-500/15 disabled:opacity-60"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-4 w-4" aria-hidden="true" />
        )}
        Se déconnecter
      </button>
    </div>
  );
}

function MessageBanner({ message }: { message: Message | null }) {
  if (!message) return null;

  const styles =
    message.tone === "error"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
      : message.tone === "success"
        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
        : "border-telemetry/30 bg-telemetry/10 text-teal-100";
  const Icon =
    message.tone === "error"
      ? AlertTriangle
      : message.tone === "success"
        ? CheckCircle2
        : ShieldCheck;

  return (
    <div
      role={message.tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{message.text}</span>
    </div>
  );
}

function PwaInstallGuide({ onBack }: { onBack: () => void }) {
  return (
    <div className="space-y-4">
      <div>
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
          Web Push & iOS 16.4+
        </span>
        <h2 className="mt-1 text-lg font-black tracking-tight text-textMain">
          Installer APEX GRID
        </h2>
        <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
          Sur iPhone et iPad, les notifications push ne fonctionnent que si
          l&apos;application est ajoutée à l&apos;écran d&apos;accueil.
        </p>
      </div>

      <ol className="space-y-3 rounded-2xl border border-borderSubtle bg-bgMain p-3.5">
        <li className="flex items-start gap-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted">
            <Share className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-[11px] font-bold text-textMain">
              1. Ouvrir dans Safari
            </span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-textMuted">
              puis toucher l&apos;icône Partager.
            </span>
          </div>
        </li>
        <li className="flex items-start gap-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted">
            <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-[11px] font-bold text-textMain">
              2. Sur l&apos;écran d&apos;accueil
            </span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-textMuted">
              puis ouvrir l&apos;icône APEX GRID comme une application.
            </span>
          </div>
        </li>
        <li className="flex items-start gap-2.5">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted">
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <span className="block text-[11px] font-bold text-textMain">
              3. Activer les rappels
            </span>
            <span className="mt-0.5 block text-[11px] leading-relaxed text-textMuted">
              pour tes pronos, 1 h avant chaque départ et quand ton score est
              disponible.
            </span>
          </div>
        </li>
      </ol>

      <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] leading-relaxed text-textMuted">
        Sur Android et ordinateur : menu du navigateur →{" "}
        <strong className="text-textMain">Installer l&apos;application</strong>.
        La demande d&apos;autorisation ne sera faite qu&apos;après une action
        volontaire.
      </div>

      <button
        type="button"
        onClick={onBack}
        className="flex min-h-touch w-full items-center justify-center rounded-xl border border-borderSubtle bg-bgMain text-xs font-bold text-textMuted transition hover:text-textMain"
      >
        Retour à la connexion
      </button>
    </div>
  );
}
