export function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

/** Strict same-origin check used for every state-changing auth route. */
export function isAllowedOrigin(
  origin: string | null | undefined,
  allowedOrigins: readonly string[],
): boolean {
  if (!origin) return false;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;

  return allowedOrigins.some(
    (allowed) => normalizeOrigin(allowed) === normalized,
  );
}

export function isRequestOriginAllowed(
  request: Request,
  appUrl: string,
): boolean {
  let requestOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return false;
  }

  return isAllowedOrigin(request.headers.get("origin"), [
    appUrl,
    requestOrigin,
  ]);
}
