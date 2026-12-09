import "dotenv/config";

import { defineConfig } from "drizzle-kit";

if (!process.env.DATABASE_URL) {
  // Only needed for `drizzle-kit migrate` / `studio`; `generate` works without it.
  console.warn("[drizzle] DATABASE_URL is not set.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://invalid:invalid@localhost:5432/invalid",
  },
});
