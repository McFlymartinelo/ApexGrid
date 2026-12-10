import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "../src/lib/classification";
import {
  detectSafetyCarDeployment,
  dnfBucketForCount,
  paddockQuestionPoints,
  resolveDnfBucket,
  resolvePaddockDuel,
} from "../src/lib/paddock";
import { scorePrediction } from "../src/lib/scoring";

/**
 * A2 demo — no database, no network. Prints the Paddock rules on a fake race
 * so the behaviour can be checked by eye.
 *
 *   npm run demo:paddock
 */

function title(text: string) {
  console.log(`\n=== ${text} ===`);
}

function row(
  driverExternalId: string,
  position: number | null,
  status: string,
  lapsCompleted: number | null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank: null, lapsCompleted };
}

const race = buildOfficialSessionResult({
  sessionType: "RACE",
  poleDriverExternalId: "LEC",
  rows: [
    row("LEC", 1, "Finished", 57),
    row("VER", 2, "Finished", 57),
    row("NOR", 3, "Finished", 57),
    row("BOR", null, "Disqualified", 30),
    row("STR", null, "Retired", 12),
    row("GAS", null, "Retired", 12),
    row("HAM", null, "Did not start", 0),
  ],
});

function duel(a: string, b: string) {
  const outcome = resolvePaddockDuel({
    driverAExternalId: a,
    driverBExternalId: b,
    result: race,
  });
  const text =
    outcome.status === "WINNER"
      ? outcome.winnerDriverExternalId
      : outcome.status === "VOID"
        ? "annulé (égalité parfaite)"
        : "en attente (donnée manquante)";
  console.log(`  ${a} vs ${b} → ${text}`);
}

title("1. Duel de coéquipiers");
duel("LEC", "VER"); // les deux finishers : le mieux classé gagne
duel("LEC", "BOR"); // un seul finisher : LEC gagne malgré les 30 tours de BOR
duel("STR", "BOR"); // aucun finisher : le plus de tours gagne
duel("STR", "GAS"); // même nombre de tours : duel annulé

title("2. Safety Car (les VSC ne comptent pas)");
console.log(
  "  VSC seulement          →",
  detectSafetyCarDeployment([
    { message: "VIRTUAL SAFETY CAR DEPLOYED" },
    { message: "VSC ENDING" },
  ]),
);
console.log(
  "  Vraie Safety Car       →",
  detectSafetyCarDeployment([
    { message: "VIRTUAL SAFETY CAR DEPLOYED" },
    { message: "SAFETY CAR DEPLOYED" },
  ]),
);

title("3. Seaux d'abandons");
console.log(`  1 abandon  → ${dnfBucketForCount(1)}`);
console.log(`  2 abandons → ${dnfBucketForCount(2)}`);
console.log(`  4 abandons → ${dnfBucketForCount(4)}`);
const bucket = resolveDnfBucket(race);
console.log(
  `  Cette course (DNF+DNS+DSQ, ici ${bucket.status === "RESOLVED" ? bucket.count : "?"}) → ${
    bucket.status === "RESOLVED" ? bucket.bucket : "en attente"
  }`,
);

title("4. Rareté (10 à 20 points par bonne réponse)");
for (const share of [100, 50, 0]) {
  console.log(`  ${share} % des joueurs ont choisi la même réponse → ${paddockQuestionPoints(share)} pts`);
}

title("5. Chaîne de scoring complète");
const duelOutcome = resolvePaddockDuel({
  driverAExternalId: "LEC",
  driverBExternalId: "VER",
  result: race,
});
const paddock = {
  picks: {
    duelDriverExternalId: "LEC",
    safetyCarDeployed: true,
    dnfBucket: "4_PLUS" as const,
  },
  duel: duelOutcome,
  safetyCar: { status: "RESOLVED" as const, deployed: true },
  dnfBucket: bucket,
  sharesPct: { duel: 50, safetyCar: 50, dnfBucket: 50 },
};

const noGrid = [
  {
    sessionType: "RACE" as const,
    picks: {
      p1: null,
      p2: null,
      p3: null,
      pole: null,
      fastest_lap: null,
      dnf: null,
    },
    odds: [],
    result: race,
    paddock,
  },
];

for (const input of noGrid) {
  const base = scorePrediction(input);
  console.log(`\n  Sans joker — sous-total ${base.subtotal}, total ${base.total}`);
  for (const line of base.lines.filter((entry) => entry.bet.startsWith("PADDOCK"))) {
    console.log(
      `    ${line.bet.padEnd(20)} ${line.outcome.padEnd(8)} +${line.points} pts (part ${line.sharePct} %, bonus ${line.rarityBonus ?? 0})`,
    );
  }

  const boosted = scorePrediction(input, {
    v15: { jokers: { drsDouble: true }, streakBefore: 3 },
  });
  console.log(
    `  Avec DRS ×2 et série ×1,10 — sous-total ${boosted.subtotal}, total ${boosted.total}`,
  );
}

const pending = scorePrediction({
  ...noGrid[0]!,
  paddock: {
    ...paddock,
    safetyCar: { status: "PENDING" as const },
    sharesPct: { duel: 50, safetyCar: null, dnfBucket: 50 },
  },
});
console.log(
  `\n  Safety Car encore inconnue — complet : ${pending.complete}, total ${pending.total} (le SC reste en attente)`,
);

console.log("\nFin de la démo.");
