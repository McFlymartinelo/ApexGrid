"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import type { CarViewer, WindStyle } from "@/lib/car-3d/detailed.mjs";
import {
  carModelUrl,
  EXTERNAL_MODELS,
  MODEL_AUTHOR,
  MODEL_LICENSE,
} from "@/lib/car-3d/external-models";
import { ENGINE_VIEWS, type EngineView } from "@/lib/car-3d/engine-views";
import { FLAP_ZONES, type FlapZone } from "@/lib/car-3d/flap-zones";
import type { CarOptions, CarView } from "@/lib/car-3d/renderer.mjs";
import {
  DRIVER_ACCENTS,
  ENGINE_PARTS,
  type CarSpec,
  type EnginePartId,
} from "@/lib/car-3d/specs";

export type CarDriver = { id: string; name: string; number: number | null };
export type EngineMate = { id: string; name: string; color: string };

type Mode = "body" | "engine" | "aero";
type ViewId = "front" | "side" | "back" | "top";

const MODES: readonly { id: Mode; label: string }[] = [
  { id: "body", label: "Carrosserie" },
  { id: "engine", label: "Moteur" },
  { id: "aero", label: "Ailerons" },
];

const HOME_VIEWS: Record<Mode, CarView> = {
  body: { yaw: 0.78, pitch: 0.24, dist: 0.75, tx: 0, ty: 12, tz: -18 },
  engine: { yaw: -2, pitch: 0.62, dist: 0.44, tx: 0, ty: 10, tz: 70 },
  aero: { yaw: 1.05, pitch: 0.3, dist: 0.86, tx: 0, ty: 14, tz: -32 },
};

/**
 * Higher up: the endplates of the external models hide the front flaps. Further
 * back too, like the views below, to keep the wake of the rear wing in sight.
 */
const MODEL_AERO_VIEW: CarView = {
  yaw: 0.62, pitch: 0.5, dist: 0.92, tx: 0, ty: 34, tz: 25,
};

const WIND_VIEWS: Partial<Record<ViewId, CarView>> = {
  side: { yaw: 1.571, pitch: 0.07, dist: 1.02, tx: 0, ty: 50, tz: 75 },
  back: { yaw: 2.3, pitch: 0.24, dist: 0.95, tx: 0, ty: 45, tz: 110 },
  top: { yaw: 1.571, pitch: 1.5, dist: 1.02, tx: 0, ty: 14, tz: 75 },
};

const WINDS: readonly { id: WindStyle; label: string }[] = [
  { id: "lines", label: "Filets d'air" },
  { id: "smoke", label: "Fumée" },
  { id: "off", label: "Sans vent" },
];

/** Said about the rear wings that turn over, once open. */
const FLIPPING_WINGS: Partial<Record<CarSpec["key"], string>> = {
  FER: "Particularité de la Ferrari : à l'arrière, les volets basculent vers l'arrière et se retournent complètement. C'est l'aileron «\u00a0Macarena\u00a0».",
  RBR: "Particularité de la Red Bull : à l'arrière, les volets basculent vers l'avant et finissent à l'envers, au-dessus de l'aileron.",
  MCL: "Particularité de la McLaren : à l'arrière, les volets basculent vers l'avant et finissent à l'envers. L'écurie l'appelle «\u00a0H-Wing\u00a0».",
};

const VIEWS: readonly { id: ViewId; label: string; view: CarView }[] = [
  {
    id: "front",
    label: "Avant",
    view: { yaw: 0, pitch: 0.16, dist: 0.6, tx: 0, ty: 26, tz: 0 },
  },
  {
    id: "side",
    label: "Profil",
    view: { yaw: 1.571, pitch: 0.07, dist: 0.79, tx: 0, ty: 24, tz: -9 },
  },
  {
    id: "back",
    label: "Arrière",
    view: { yaw: 2.55, pitch: 0.3, dist: 0.68, tx: 0, ty: 14, tz: 0 },
  },
  {
    id: "top",
    label: "Dessus",
    view: { yaw: 1.571, pitch: 1.5, dist: 0.89, tx: 0, ty: 14, tz: -9 },
  },
];

async function createViewer(
  canvas: HTMLCanvasElement,
  options: CarOptions,
  model: string | undefined,
  signal: AbortSignal,
  flaps: readonly FlapZone[] | undefined,
  engine: EngineView | undefined,
): Promise<CarViewer> {
  if (model) {
    const { DetailedCar } = await import("@/lib/car-3d/detailed.mjs");
    const viewer = new DetailedCar(canvas, options);
    try {
      await viewer.open(model, signal, flaps, engine);
      return viewer;
    } catch (error) {
      viewer.stop();
      throw error;
    }
  }
  const { Car3D } = await import("@/lib/car-3d/renderer.mjs");
  return new Car3D(canvas, options);
}

const choice = (active: boolean) =>
  active
    ? "border-telemetry bg-telemetry/10 text-textMain"
    : "border-borderSubtle bg-bgMain text-textMain hover:border-textMuted/40";

/** 3D car, power unit and wings of the current-season constructor. */
export function ConstructorCar({
  spec,
  teamName,
  teamColor,
  drivers,
  engineMates,
  onSelectTeam,
}: {
  spec: CarSpec;
  teamName: string;
  teamColor: string;
  drivers: CarDriver[];
  engineMates: EngineMate[];
  onSelectTeam: (constructorId: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("body");
  const [part, setPart] = useState<EnginePartId>("ice");
  const [straight, setStraight] = useState(false);
  const [wind, setWind] = useState<WindStyle>("lines");
  const [view, setView] = useState<ViewId | null>(null);
  const [driverId, setDriverId] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [car, setCar] = useState<CarViewer | null>(null);
  /** Bumped to rebuild the viewer after the browser dropped its context. */
  const [attempt, setAttempt] = useState(0);

  const source = EXTERNAL_MODELS[spec.key];
  const flaps = FLAP_ZONES[spec.key];
  const engine = ENGINE_VIEWS[spec.key];
  const model = source ? carModelUrl(spec.key) : undefined;
  const [missingModel, setMissingModel] = useState<string | null>(null);
  const shownModel = model === missingModel ? undefined : model;

  const stageRef = useRef<HTMLDivElement>(null);
  const pinsRef = useRef<HTMLDivElement>(null);

  const driverIndex = Math.max(
    0,
    drivers.findIndex((driver) => driver.id === driverId),
  );
  const raceNumber = drivers[driverIndex]?.number ?? null;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let cancelled = false;
    // Leaving the team also stops its download.
    const download = new AbortController();
    let viewer: CarViewer | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    // A stopped WebGL canvas cannot be reused, so each viewer owns its canvas.
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    setStatus("loading");

    stage.append(canvas);
    createViewer(
      canvas,
      {
        still: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        font: getComputedStyle(document.body).fontFamily,
        onTurn: () => setView(null),
        onLost: () => {
          retry = setTimeout(() => setAttempt((count) => count + 1), 300);
        },
        onDraw: (current, width, height) => {
          const pins = pinsRef.current?.children;
          if (!pins) return;
          ENGINE_PARTS.forEach((entry, index) => {
            const pin = pins[index];
            if (!(pin instanceof HTMLElement)) return;
            const point =
              (shownModel && engine?.points[entry.id]) || entry.point;
            const [x, y] = current.proj(point, width, height);
            pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
          });
        },
      },
      shownModel,
      download.signal,
      flaps,
      engine,
    )
      .then((created) => {
        if (cancelled) {
          created.stop();
          return;
        }
        viewer = created;
        if (!viewer.gl) {
          setStatus("failed");
          return;
        }
        viewer.bind();
        viewer.go(HOME_VIEWS.body, true);
        setCar(viewer);
        setStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        // Not installed on this server, or unreadable: show our own car.
        if (shownModel) setMissingModel(shownModel);
        else setStatus("failed");
      });

    return () => {
      cancelled = true;
      download.abort();
      clearTimeout(retry);
      viewer?.stop();
      canvas.remove();
      setCar(null);
    };
  }, [attempt, shownModel, flaps, engine]);

  useEffect(() => {
    car?.paint(
      spec.key,
      raceNumber,
      DRIVER_ACCENTS[driverIndex % DRIVER_ACCENTS.length],
      teamColor,
    );
  }, [car, spec.key, raceNumber, driverIndex, teamColor]);

  useEffect(() => {
    car?.go(mode === "aero" && shownModel ? MODEL_AERO_VIEW : HOME_VIEWS[mode]);
  }, [car, mode, shownModel]);

  useEffect(() => {
    if (!car) return;
    car.tg = mode === "engine" ? 1 : 0;
    car.tf = mode === "aero" && straight ? 1 : 0;
    car.sel = mode === "engine" ? part : "";
    car.mark = mode === "aero" ? -1 : 0;
    if (shownModel) car.wind = mode === "aero" ? wind : "off";
    car.wake();
  }, [car, mode, straight, part, wind, shownModel]);

  const label = `Voiture ${teamName} ${spec.chassis} en 3D. Fais glisser ou utilise les flèches pour la tourner.`;

  // The canvas is created by hand, so its accessible name is set here.
  useEffect(() => {
    const canvas = stageRef.current?.querySelector("canvas");
    if (!canvas) return;
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", label);
    canvas.style.cssText = "cursor:grab;touch-action:pan-y;outline-offset:-3px";
  }, [car, label]);

  const credit = shownModel && source && (
    <Note>
      Modèle 3D :{" "}
      <CreditLink href={source}>{spec.chassis}</CreditLink> par{" "}
      <CreditLink href={MODEL_AUTHOR.url}>
        {MODEL_AUTHOR.name}
      </CreditLink>
      , licence{" "}
      <CreditLink href={MODEL_LICENSE.url}>
        {MODEL_LICENSE.name}
      </CreditLink>
      . Fichier allégé, couleurs ajustées, ailerons animés et moteur complété
      pour l&apos;app.
    </Note>
  );

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="lg:sticky lg:top-0 lg:self-start">
        <div
          className="relative h-[270px] lg:h-[clamp(280px,calc(88dvh-300px),460px)]"
          style={{
            backgroundImage: `radial-gradient(90% 70% at 50% 100%, ${teamColor}1F 0%, transparent 70%)`,
          }}
        >
          <div ref={stageRef} className="absolute inset-0" />

          {status !== "ready" && (
            <p
              role="status"
              className="absolute inset-0 grid place-items-center px-10 text-center text-xs text-textMuted"
            >
              {status === "loading"
                ? "Chargement de la voiture…"
                : "La vue 3D n'est pas disponible sur cet appareil."}
            </p>
          )}

          <div
            ref={pinsRef}
            className={`pointer-events-none absolute inset-0 overflow-hidden ${
              mode === "engine" && status === "ready" ? "" : "invisible"
            }`}
          >
            {ENGINE_PARTS.map((entry, index) => (
              <button
                key={entry.id}
                type="button"
                aria-label={entry.label}
                aria-pressed={part === entry.id}
                onClick={() => setPart(entry.id)}
                className="pointer-events-auto absolute -left-[22px] -top-[22px] grid h-11 w-11 place-items-center"
              >
                <PartNumber value={index + 1} active={part === entry.id} pin />
              </button>
            ))}
          </div>

          {status === "ready" && (
            <div
              role="group"
              aria-label="Angle de vue"
              className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 rounded-full bg-bgMain/60 px-1.5"
            >
              {VIEWS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={view === entry.id}
                  onClick={() => {
                    setView(entry.id);
                    car?.go(
                      (mode === "aero" && shownModel && WIND_VIEWS[entry.id]) ||
                        entry.view,
                    );
                  }}
                  className={`min-h-touch px-2.5 text-xs font-bold transition hover:text-textMain ${
                    view === entry.id ? "text-textMain" : "text-textMuted"
                  }`}
                >
                  {entry.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 pt-2 lg:pb-4">
          <div
            role="group"
            aria-label="Partie de la voiture"
            className="mx-auto grid max-w-md grid-cols-3 gap-1 rounded-2xl border border-borderSubtle bg-bgMain p-1"
          >
            {MODES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-pressed={mode === entry.id}
                onClick={() => {
                  setMode(entry.id);
                  setView(null);
                }}
                className={`min-h-touch rounded-xl px-1 text-[13px] font-extrabold transition ${
                  mode === entry.id
                    ? "bg-racingRed text-white"
                    : "text-textMuted hover:bg-surfaceAlt hover:text-textMain"
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 lg:border-l lg:border-borderSubtle">
        {mode === "body" && (
          <>
            <Heading eyebrow="Châssis" title={spec.chassis} />
            {drivers.length > 0 && (
              <div
                role="group"
                aria-label="Pilote affiché"
                className="grid grid-cols-2 gap-2"
              >
                {drivers.map((driver, index) => (
                  <button
                    key={driver.id}
                    type="button"
                    aria-pressed={index === driverIndex}
                    onClick={() => setDriverId(driver.id)}
                    className={`flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-xl border px-3 text-left transition ${choice(index === driverIndex)}`}
                  >
                    {driver.number !== null && (
                      <span
                        className={`font-mono text-lg font-extrabold ${
                          index === driverIndex
                            ? "text-telemetry"
                            : "text-textMuted"
                        }`}
                      >
                        {driver.number}
                      </span>
                    )}
                    <span className="truncate text-sm font-bold">
                      {driver.name}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <Facts
              rows={[
                ["Moteur", spec.powerUnit],
                ["Base", spec.base],
              ]}
            />
            {credit}
            <Box title="Gabarit 2026">
              <dl className="grid grid-cols-3 gap-2">
                {[
                  ["3,40 m", "empattement"],
                  ["1,90 m", "largeur"],
                  ["768 kg", "masse mini"],
                ].map(([value, name]) => (
                  <div key={name} className="flex flex-col-reverse justify-end">
                    <dt className="text-xs text-textMuted">{name}</dt>
                    <dd className="font-mono text-base font-extrabold text-textMain">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <Note>
                Limites du règlement, les mêmes pour les 11 écuries. Face à 2025
                : 20 cm de moins en empattement, 10 cm en largeur et 30 kg en
                moins.
              </Note>
            </Box>
          </>
        )}

        {mode === "engine" && (
          <>
            <Heading eyebrow="Groupe propulsif" title={spec.powerUnit} />
            <div>
              <div aria-hidden="true" className="flex h-3 gap-[3px]">
                <span className="flex-[400] rounded-l-md bg-racingRedLight" />
                <span className="flex-[350] rounded-r-md bg-telemetry" />
              </div>
              <div className="mt-2 flex justify-between gap-3 text-xs text-textMuted">
                <p>
                  <strong className="block font-mono text-base text-racingRedLight">
                    400 kW
                  </strong>
                  thermique, env. 540 ch
                </p>
                <p className="text-right">
                  <strong className="block font-mono text-base text-telemetry">
                    350 kW
                  </strong>
                  électrique, env. 475 ch
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              {ENGINE_PARTS.map((entry, index) => {
                const active = part === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    aria-expanded={active}
                    onClick={() => setPart(entry.id)}
                    className={`flex min-h-[48px] w-full gap-3 rounded-xl border px-3 py-2.5 text-left transition ${choice(active)}`}
                  >
                    <PartNumber value={index + 1} active={active} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-extrabold leading-[26px]">
                        {entry.label}
                      </span>
                      {active && (
                        <span className="mt-0.5 block text-[13px] leading-relaxed text-slate-300">
                          {entry.text}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <Box
              title={
                engineMates.length > 0
                  ? "Même moteur chez"
                  : "Seule écurie avec ce moteur"
              }
            >
              {engineMates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {engineMates.map((mate) => (
                    <button
                      key={mate.id}
                      type="button"
                      onClick={() => onSelectTeam(mate.id)}
                      className="flex min-h-touch items-center gap-2 rounded-full border border-borderSubtle bg-surface px-3.5 text-[13px] font-bold text-textMain transition hover:border-textMuted/40"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: mate.color }}
                      />
                      {mate.name}
                    </button>
                  ))}
                </div>
              )}
            </Box>
            <Note>
              Plafonds du règlement. Les écuries ne publient pas leur puissance
              réelle, et l&apos;intérieur est une illustration, pas le vrai
              moteur de l&apos;écurie.
            </Note>
            {credit}
          </>
        )}

        {mode === "aero" && (
          <>
            <div
              role="group"
              aria-label="Position des ailerons"
              className="grid grid-cols-2 gap-2"
            >
              {[false, true].map((open) => (
                <button
                  key={String(open)}
                  type="button"
                  aria-pressed={straight === open}
                  onClick={() => setStraight(open)}
                  className={`min-h-[52px] rounded-xl border text-sm font-extrabold transition ${choice(straight === open)}`}
                >
                  {open ? "Ligne droite" : "Virage"}
                </button>
              ))}
            </div>
            <Box
              title={
                straight
                  ? "Volets ouverts, moins de traînée"
                  : "Volets fermés, plus d'appui"
              }
            >
              <p className="text-[13px] leading-relaxed text-slate-300">
                {straight
                  ? "Les volets avant et arrière (en turquoise) se couchent pour laisser filer l'air. La voiture gagne en vitesse de pointe."
                  : "Les volets avant et arrière (en turquoise) se redressent et plaquent la voiture au sol. Elle passe plus vite en courbe."}
              </p>
              {straight && shownModel && FLIPPING_WINGS[spec.key] && (
                <p className="text-[13px] leading-relaxed text-slate-300">
                  {FLIPPING_WINGS[spec.key]}
                </p>
              )}
              {shownModel && wind !== "off" && (
                <p className="text-[13px] leading-relaxed text-slate-300">
                  {straight
                    ? "L'air file presque à plat au-dessus de l'aileron arrière et laisse un sillage calme."
                    : "L'air que les volets touchent, en turquoise lui aussi, est rejeté vers le haut et tourbillonne derrière la voiture."}
                </p>
              )}
            </Box>
            {shownModel && (
              <div>
                <p className="text-[13px] font-bold text-textMain">Vent</p>
                <div
                  role="group"
                  aria-label="Style du vent"
                  className="mt-2 grid grid-cols-3 gap-1 rounded-2xl border border-borderSubtle bg-bgMain p-1"
                >
                  {WINDS.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      aria-pressed={wind === entry.id}
                      onClick={() => setWind(entry.id)}
                      className={`min-h-touch rounded-xl px-1 text-[13px] font-bold transition ${
                        wind === entry.id
                          ? "bg-surfaceAlt text-textMain"
                          : "text-textMuted hover:text-textMain"
                      }`}
                    >
                      {entry.label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-textMuted">
                  Une illustration, pas un calcul de soufflerie.
                </p>
              </div>
            )}
            <Facts
              rows={[
                ["Appui", "env. 30 % de moins"],
                ["Traînée", "env. 55 % de moins"],
                ["DRS", "supprimé"],
              ]}
            />
            <Note>
              Comparé aux voitures de 2025. Le DRS est remplacé par le mode
              dépassement : à moins d&apos;une seconde de la voiture devant, le
              pilote dispose de plus de puissance électrique.
            </Note>
            {credit}
          </>
        )}
      </div>
    </div>
  );
}

function PartNumber({
  value,
  active,
  pin = false,
}: {
  value: number;
  active: boolean;
  pin?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full font-mono text-[13px] font-extrabold ${
        active ? "bg-telemetry text-bgMain" : "bg-bgMain text-textMain"
      } ${pin ? `border-2 ${active ? "border-white" : "border-telemetry"}` : ""}`}
    >
      {value}
    </span>
  );
}

function Heading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="text-[13px] text-textMuted">{eyebrow}</p>
      <h3 className="mt-0.5 text-2xl font-black leading-tight tracking-tight text-textMain">
        {title}
      </h3>
    </div>
  );
}

function Facts({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className="text-[13px]">
      {rows.map(([name, value]) => (
        <div
          key={name}
          className="flex items-baseline justify-between gap-3 border-t border-borderSubtle py-2.5"
        >
          <dt className="text-textMuted">{name}</dt>
          <dd className="text-right font-bold text-textMain">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-bgMain p-3.5">
      <h3 className="text-sm font-extrabold text-textMain">{title}</h3>
      {children}
    </section>
  );
}

function CreditLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2 hover:text-textMain"
    >
      {children}
    </a>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-textMuted">{children}</p>;
}
