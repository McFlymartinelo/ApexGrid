const MAX_IP_LENGTH = 64;

function firstForwardedFor(value: string | null): string | null {
  if (!value) return null;
  return value.split(",")[0]?.trim() ?? null;
}

/**
 * Client IP used for rate limiting. Priority: Cloudflare (the deployment is
 * behind a Cloudflare Tunnel), then X-Real-IP, then the first X-Forwarded-For
 * entry. A trusted reverse proxy is required: direct exposure would make the
 * header spoofable.
 */
export function getClientIp(headers: Headers): string {
  const candidates = [
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    firstForwardedFor(headers.get("x-forwarded-for")),
  ];

  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (value && value.length <= MAX_IP_LENGTH) return value;
  }

  return "unknown";
}
