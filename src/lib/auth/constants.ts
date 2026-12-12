/** Frozen authentication constants (§5). */

export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_LENGTH = 6;

export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_COOKIE_NAME = "apex_session";
export const SESSION_ISSUER = "apex-grid";
export const SESSION_AUDIENCE = "session";

export const SIGNUP_TICKET_TTL_SECONDS = 10 * 60;
export const SIGNUP_AUDIENCE = "signup";

export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 32;

/** RFC 5321 upper bound, also keeps OTP rate-limit keys bounded. */
export const EMAIL_MAX_LENGTH = 254;
