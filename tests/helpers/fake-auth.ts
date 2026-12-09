import { OTP_MAX_ATTEMPTS } from "@/lib/auth/constants";
import {
  getRetryAfterSeconds,
  getWindowStart,
} from "@/lib/auth/rate-limit";
import type {
  AuthRepository,
  AuthUser,
  ChallengeRecord,
  CreateChallengeInput,
  CreateUserInput,
  RateLimiter,
  RateLimitRequest,
  SendOtp,
} from "@/lib/auth/types";

export const TEST_OTP_SECRET = "test-otp-secret-0123456789-abcdefgh";

export function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: "user-1",
    email: "florian@example.com",
    displayName: "Florian Demo",
    avatarSeed: "FD",
    ...overrides,
  };
}

export function createMemoryAuthRepository(seedUsers: AuthUser[] = []) {
  const users = new Map(seedUsers.map((user) => [user.email, user]));
  const challenges: ChallengeRecord[] = [];
  let counter = 0;

  const repo: AuthRepository = {
    async findUserByEmail(email) {
      return users.get(email) ?? null;
    },
    async findUserById(id) {
      return [...users.values()].find((user) => user.id === id) ?? null;
    },
    async createUser(input: CreateUserInput) {
      const existing = users.get(input.email);
      if (existing) return existing;
      counter += 1;
      const user: AuthUser = {
        id: `user-${counter}`,
        email: input.email,
        displayName: input.displayName,
        avatarSeed: input.avatarSeed,
      };
      users.set(user.email, user);
      return user;
    },
    async invalidateChallenges(email, at) {
      for (const challenge of challenges) {
        if (challenge.email === email && challenge.consumedAt === null) {
          challenge.consumedAt = at;
        }
      }
    },
    async createChallenge(input: CreateChallengeInput) {
      counter += 1;
      const challenge: ChallengeRecord = {
        id: `challenge-${counter}`,
        userId: input.userId,
        email: input.email,
        codeHash: input.codeHash,
        expiresAt: input.expiresAt,
        attempts: 0,
        consumedAt: null,
        createdAt: input.createdAt,
      };
      challenges.push(challenge);
      return challenge;
    },
    async findLatestOpenChallenge(email) {
      const open = challenges.filter(
        (challenge) =>
          challenge.email === email && challenge.consumedAt === null,
      );
      return open.at(-1) ?? null;
    },
    async incrementAttempts(challengeId) {
      const challenge = challenges.find((item) => item.id === challengeId);
      if (!challenge || challenge.consumedAt !== null) {
        return OTP_MAX_ATTEMPTS;
      }
      challenge.attempts += 1;
      return challenge.attempts;
    },
    async consumeChallenge(challengeId, at) {
      const challenge = challenges.find(
        (item) => item.id === challengeId && item.consumedAt === null,
      );
      if (!challenge) return false;
      challenge.consumedAt = at;
      return true;
    },
  };

  return { repo, users, challenges };
}

export function createMemoryRateLimiter() {
  const counters = new Map<string, number>();
  const calls: RateLimitRequest[] = [];

  const limiter: RateLimiter = {
    async consume(input) {
      calls.push(input);
      const windowStart = getWindowStart(input.now, input.windowSeconds);
      const key = `${input.key}@${windowStart.toISOString()}`;
      const count = (counters.get(key) ?? 0) + 1;
      counters.set(key, count);

      const allowed = count <= input.limit;
      return {
        allowed,
        retryAfterSeconds: allowed
          ? 0
          : getRetryAfterSeconds(input.now, windowStart, input.windowSeconds),
      };
    },
  };

  return { limiter, calls, counters };
}

export function createDeniedRateLimiter(): RateLimiter {
  return {
    async consume() {
      return { allowed: false, retryAfterSeconds: 120 };
    },
  };
}

export function createSendSpy() {
  const sent: { email: string; code: string }[] = [];
  let failure: Error | null = null;

  const send: SendOtp = async (input) => {
    if (failure) throw failure;
    sent.push(input);
  };

  return {
    sent,
    send,
    failWith(error: Error) {
      failure = error;
    },
  };
}
