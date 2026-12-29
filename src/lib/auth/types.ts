export type AuthUser = {
  id: string;
  email: string;
  displayName: string;
  avatarSeed: string;
  /** Profile customisation; optional so test fakes stay minimal. */
  avatarColor?: string | null;
  /** `avatar_updated_at` in ms when a custom photo exists. */
  avatarVersion?: number | null;
};

export type ChallengeRecord = {
  id: string;
  userId: string | null;
  email: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
};

export type CreateUserInput = {
  email: string;
  displayName: string;
  avatarSeed: string;
};

export type CreateChallengeInput = {
  userId: string | null;
  email: string;
  codeHash: string;
  expiresAt: Date;
  createdAt: Date;
};

/**
 * Persistence boundary of the auth service. The Drizzle implementation lives
 * in `repository.ts`; unit tests use an in-memory fake.
 */
export interface AuthRepository {
  findUserByEmail(email: string): Promise<AuthUser | null>;
  findUserById(id: string): Promise<AuthUser | null>;
  createUser(input: CreateUserInput): Promise<AuthUser>;
  /** Marks every open challenge for this e-mail as consumed. */
  invalidateChallenges(email: string, at: Date): Promise<void>;
  createChallenge(input: CreateChallengeInput): Promise<ChallengeRecord>;
  /** Latest unconsumed challenge, even if expired (so expiry can be reported). */
  findLatestOpenChallenge(email: string): Promise<ChallengeRecord | null>;
  /** Returns the new attempt count. */
  incrementAttempts(challengeId: string): Promise<number>;
  /** Returns false when another request already consumed it. */
  consumeChallenge(challengeId: string, at: Date): Promise<boolean>;
}

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export type RateLimitRequest = {
  key: string;
  limit: number;
  windowSeconds: number;
  now: Date;
};

export interface RateLimiter {
  consume(input: RateLimitRequest): Promise<RateLimitResult>;
}

export type SendOtp = (input: { email: string; code: string }) => Promise<void>;

/** Dependencies shared by every auth operation. */
export type AuthBaseDeps = {
  repo: AuthRepository;
  rateLimiter: RateLimiter;
  /** Injected clock: the service never calls Date.now() itself. */
  now: Date;
};

export type RequestOtpDeps = AuthBaseDeps & {
  sendOtp: SendOtp;
  otpSecret: string;
  /** Test seam; defaults to a cryptographically random 6-digit code. */
  codeGenerator?: () => string;
};

type SignupGate = {
  /** Decides whether a new account may be created for a verified e-mail. */
  maySignUp: (email: string) => boolean;
};

export type VerifyOtpDeps = AuthBaseDeps &
  SignupGate & {
    otpSecret: string;
  };

export type CompleteSignupDeps = AuthBaseDeps & SignupGate;

export type VerifyOtpResult =
  | { kind: "session"; user: AuthUser }
  | { kind: "signup"; email: string };

export type AuthErrorCode =
  | "RATE_LIMITED"
  | "CODE_INVALID"
  | "CODE_EXPIRED"
  | "TOO_MANY_ATTEMPTS"
  | "SEND_FAILED"
  | "INVALID_DISPLAY_NAME"
  | "INVALID_TICKET"
  | "SIGNUP_CLOSED";

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
    this.name = "AuthError";
  }
}
