import { and, desc, eq, isNull, sql } from "drizzle-orm";

import type { Database } from "../db";
import { authChallenges, users } from "../db/schema";
import { OTP_MAX_ATTEMPTS } from "./constants";
import type {
  AuthRepository,
  AuthUser,
  ChallengeRecord,
  CreateChallengeInput,
  CreateUserInput,
} from "./types";

type UserRow = {
  id: string;
  email: string;
  displayName: string;
  avatarSeed: string;
  avatarColor?: string | null;
  avatarUpdatedAt?: Date | null;
};

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    avatarSeed: row.avatarSeed,
    avatarColor: row.avatarColor ?? null,
    avatarVersion: row.avatarUpdatedAt?.getTime() ?? null,
  };
}

const userColumns = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  avatarSeed: users.avatarSeed,
  avatarColor: users.avatarColor,
  avatarUpdatedAt: users.avatarUpdatedAt,
};

function toChallenge(row: typeof authChallenges.$inferSelect): ChallengeRecord {
  return {
    id: row.id,
    userId: row.userId,
    email: row.email,
    codeHash: row.codeHash,
    expiresAt: row.expiresAt,
    attempts: row.attempts,
    consumedAt: row.consumedAt,
    createdAt: row.createdAt,
  };
}

export function createAuthRepository(db: Database): AuthRepository {
  return {
    async findUserByEmail(email) {
      const [row] = await db
        .select(userColumns)
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      return row ? toAuthUser(row) : null;
    },

    async findUserById(id) {
      const [row] = await db
        .select(userColumns)
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      return row ? toAuthUser(row) : null;
    },

    async createUser(input: CreateUserInput) {
      const [inserted] = await db
        .insert(users)
        .values({
          email: input.email,
          displayName: input.displayName,
          avatarSeed: input.avatarSeed,
        })
        .onConflictDoNothing({ target: users.email })
        .returning(userColumns);

      if (inserted) return toAuthUser(inserted);

      // Concurrent sign-up for the same e-mail: return the winning row.
      const [existing] = await db
        .select(userColumns)
        .from(users)
        .where(eq(users.email, input.email))
        .limit(1);
      if (!existing) {
        throw new Error("User insert conflicted but no row was found.");
      }
      return toAuthUser(existing);
    },

    async invalidateChallenges(email, at) {
      await db
        .update(authChallenges)
        .set({ consumedAt: at })
        .where(
          and(
            eq(authChallenges.email, email),
            isNull(authChallenges.consumedAt),
          ),
        );
    },

    async createChallenge(input: CreateChallengeInput) {
      const [row] = await db
        .insert(authChallenges)
        .values({
          userId: input.userId,
          email: input.email,
          codeHash: input.codeHash,
          expiresAt: input.expiresAt,
          createdAt: input.createdAt,
        })
        .returning();
      if (!row) throw new Error("Challenge insert returned no row.");
      return toChallenge(row);
    },

    async findLatestOpenChallenge(email) {
      const [row] = await db
        .select()
        .from(authChallenges)
        .where(
          and(
            eq(authChallenges.email, email),
            isNull(authChallenges.consumedAt),
          ),
        )
        .orderBy(desc(authChallenges.createdAt))
        .limit(1);
      return row ? toChallenge(row) : null;
    },

    async incrementAttempts(challengeId) {
      const [row] = await db
        .update(authChallenges)
        .set({ attempts: sql`${authChallenges.attempts} + 1` })
        .where(
          and(
            eq(authChallenges.id, challengeId),
            isNull(authChallenges.consumedAt),
          ),
        )
        .returning({ attempts: authChallenges.attempts });
      return row?.attempts ?? OTP_MAX_ATTEMPTS;
    },

    async consumeChallenge(challengeId, at) {
      const rows = await db
        .update(authChallenges)
        .set({ consumedAt: at })
        .where(
          and(
            eq(authChallenges.id, challengeId),
            isNull(authChallenges.consumedAt),
          ),
        )
        .returning({ id: authChallenges.id });
      return rows.length > 0;
    },
  };
}
