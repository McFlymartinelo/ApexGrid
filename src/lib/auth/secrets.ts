const MIN_SECRET_BYTES = 32;

export function requireSecret(
  name: string,
  value: string | undefined = process.env[name],
  minBytes = MIN_SECRET_BYTES,
): string {
  const secret = value?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < minBytes) {
    throw new Error(
      `${name} must be set and at least ${minBytes} bytes long.`,
    );
  }
  return secret;
}

export function otpSecret(): string {
  return requireSecret("OTP_HMAC_SECRET");
}

export function sessionSecret(): string {
  return requireSecret("SESSION_SECRET");
}
