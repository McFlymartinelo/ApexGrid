import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { serverEnv } from "../env";

import * as schema from "./schema";

/**
 * Lazy singleton so that importing this module (e.g. during `next build`)
 * never requires DATABASE_URL.
 */
let client: ReturnType<typeof postgres> | undefined;
let database: ReturnType<typeof drizzle<typeof schema>> | undefined;

export function getDb() {
  if (!database) {
    const connectionString = serverEnv().DATABASE_URL;
    client = postgres(connectionString, {
      max: 10,
      idle_timeout: 20,
      prepare: false,
    });
    database = drizzle(client, { schema });
  }
  return database;
}

/** Raw postgres.js client, used for LISTEN/NOTIFY in Lot C. */
export function getDbClient() {
  getDb();
  if (!client) throw new Error("Database client is not initialized.");
  return client;
}

export async function closeDb() {
  await client?.end({ timeout: 5 });
  client = undefined;
  database = undefined;
}

export type Database = ReturnType<typeof getDb>;
export { schema };
