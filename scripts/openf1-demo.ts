import "dotenv/config";

import { resolveHistoricalSafetyCar } from "../src/lib/openf1/history";

/**
 * A3 demo — resolves the historical Safety Car of one race from OpenF1.
 * Historical data is free and needs no key.
 *
 *   npm run demo:openf1
 *   npm run demo:openf1 -- --year=2025 --date=2025-07-06T14:00:00Z
 */

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv
    .slice(2)
    .find((value) => value.startsWith(prefix))
    ?.slice(prefix.length);
}

async function main() {
  const year = Number(arg("year") ?? 2025);
  const startsAtUtc = new Date(
    arg("date") ?? "2025-07-06T14:00:00Z",
  );

  console.log(
    `\nRecherche OpenF1 : course ${year}, départ ${startsAtUtc.toISOString()}…`,
  );

  const result = await resolveHistoricalSafetyCar({ year, startsAtUtc });

  if (result.status === "RESOLVED") {
    console.log(`\n  Séance OpenF1   : ${result.sessionKey}`);
    console.log(`  Messages        : ${result.messageCount}`);
    console.log(
      `  Safety Car      : ${result.safetyCarDeployed ? "OUI (réelle)" : "NON"}`,
    );
    console.log(
      "\n  Les VSC sont ignorées : seules les vraies Safety Cars comptent.\n",
    );
    return;
  }

  console.log(`\n  Indisponible : ${result.reason}`);
  if (result.message) console.log(`  Détail : ${result.message}`);
  console.log(
    "\n  Dans ce cas le pari reste en attente et l'admin peut saisir le résultat.\n",
  );
}

main().catch((error) => {
  console.error(
    "[openf1-demo] failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
