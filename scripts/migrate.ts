import "dotenv/config";

import { migrate } from "drizzle-orm/postgres-js/migrator";

import { closeDb, getDb } from "../src/lib/db";

async function main() {
  const db = getDb();
  console.log("[migrate] applying migrations from ./drizzle …");
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("[migrate] done.");
}

main()
  .catch((error) => {
    console.error("[migrate] failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
