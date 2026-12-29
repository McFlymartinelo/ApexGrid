import { z } from "zod";

/**
 * Server-only environment validation. Parsed lazily so that `next build` and
 * static pages never require runtime secrets.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .refine(
      (value) =>
        value.startsWith("postgres://") || value.startsWith("postgresql://"),
      "DATABASE_URL must be a PostgreSQL connection string.",
    ),
  APP_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (!cached) {
    const result = serverEnvSchema.safeParse(process.env);
    if (!result.success) {
      const details = result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      throw new Error(`Invalid server environment — ${details}`);
    }
    cached = result.data;
  }
  return cached;
}

/** `ADMIN_EMAILS` as a lowercase set, ready for comparisons (§2.3, §6). */
export function adminEmails(): ReadonlySet<string> {
  return emailSet(process.env.ADMIN_EMAILS);
}

function emailSet(raw = ""): ReadonlySet<string> {
  return new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Whether a new account may be created for this e-mail. An empty
 * `SIGNUP_EMAILS` leaves sign-up open. Existing accounts are never concerned.
 */
export function maySignUp(email: string): boolean {
  const allowed = emailSet(process.env.SIGNUP_EMAILS);
  const target = email.trim().toLowerCase();
  return (
    allowed.size === 0 || allowed.has(target) || adminEmails().has(target)
  );
}
