const MAX_IP_LENGTH = 64;
const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9A-Fa-f:.]+$/;

function firstForwardedFor(value: string | null): string | null {
  if (!value) return null;
  return value.split(",")[0]?.trim() ?? null;
}

function isIpLike(value: string): boolean {
  return IPV4.test(value) || IPV6.test(value);
}

/**
 * Only trust `X-Forwarded-For` / `X-Real-IP` when a trusted proxy is known to
 * overwrite them. In production the default is false: behind Cloudflare Tunnel
 * the unspoofable `CF-Connecting-IP` header is used instead. Set
 * `TRUST_PROXY_HEADERS=1` when another reverse proxy overwrites both headers.
 */
export function trustedProxyHeaders(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const configured = env.TRUST_PROXY_HEADERS;
  if (configured !== undefined) return configured === "1";
  return env.NODE_ENV !== "production";
}

/**
 * Client IP used for rate limiting. The `trustProxyHeaders` argument is
 * deliberately explicit so route handlers can apply the deployment policy.
 * Invalid or oversized values are discarded: they must never become rate
 * limit keys controlled by the caller.
 */
export function getClientIp(
  headers: Headers,
  trustProxyHeaders = true,
): string {
  const candidates = trustProxyHeaders
    ? [
        headers.get("cf-connecting-ip"),
        headers.get("x-real-ip"),
        firstForwardedFor(headers.get("x-forwarded-for")),
      ]
    : [headers.get("cf-connecting-ip")];

  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && value.length <= MAX_IP_LENGTH && isIpLike(value)) {
      return value;
    }
  }

  return "unknown";
}
