import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * The live pipeline may read official scores to build league ranks, but it
 * must never write `session_scores`. This static guard complements the unit
 * tests, which do not run a database.
 */
describe("live pipeline guard", () => {
  const files = [
    "src/lib/live/service.ts",
    "src/lib/live/provisional.ts",
    "src/lib/live/f1/runner.ts",
  ];

  it.each(files)("%s never writes session_scores", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(
      /\.(insert|update|delete)\(\s*sessionScores\b/,
    );
  });

  it("writes the dedicated live score table instead", () => {
    const source = readFileSync("src/lib/live/service.ts", "utf8");
    expect(source).toMatch(/liveSessionScores/);
    expect(source).toMatch(/liveLeagueRanks/);
  });
});
