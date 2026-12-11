/**
 * Driver headshot resolution.
 *
 * We prefer the OpenF1/F1 `1col` portrait (the wider bust used by the design
 * mockup). Some OpenF1 entries point at a tiny generic silhouette (e.g. a
 * rookie without an official portrait), so an unusable OpenF1 URL falls back to
 * the official F1 `front.webp` asset cropped to a head-and-shoulders frame.
 */

import { teamMediaSlug } from "./team-media";

const F1_MEDIA_BASE = "https://media.formula1.com/image/upload";
/**
 * Head-and-shoulders crop (a bit wider than a face-only thumbnail) so the
 * portraits keep the shoulders and race suit visible, as in the design mockup.
 */
const F1_FACE_TRANSFORM = "c_fill,w_400,h_400,g_north/q_auto";

/** Real portraits are a few KB; the generic silhouette is ~700 bytes. */
const MIN_USABLE_BYTES = 1_500;
const REQUEST_TIMEOUT_MS = 5_000;
const CONCURRENCY = 8;

/**
 * OpenF1 links point at the `1col` (93×93) rendition. F1 also serves `2col`
 * (206×206) and `3col` (319×319) of the same crop; prefer the sharpest.
 */
export function highResPortraitUrl(url: string): string | null {
  if (url.includes(".transform/3col/")) return url;
  if (url.includes(".transform/1col/")) {
    return url.replace(".transform/1col/", ".transform/3col/");
  }
  if (url.includes(".transform/2col/")) {
    return url.replace(".transform/2col/", ".transform/3col/");
  }
  return null;
}

export type HeadshotFetchResponse = {
  ok: boolean;
  headers: { get(name: string): string | null };
};

export type HeadshotFetch = (
  url: string,
  init: {
    method: "HEAD";
    headers: Record<string, string>;
    signal: AbortSignal;
    cache: "no-store";
  },
) => Promise<HeadshotFetchResponse>;

export type HeadshotCandidate = {
  code: string;
  fullName: string;
  teamName: string;
  openF1Url: string | null;
};

export type ResolveHeadshotsOptions = {
  seasonYear: number;
  fetchImpl?: HeadshotFetch;
};

function strip(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]/g, "");
}

/**
 * F1 asset filenames are three letters of the given name + three of the family
 * name + a two-digit suffix (`rafcam01` for Rafael Camara). Deriving them is a
 * last resort used when OpenF1 has no URL at all.
 */
export function deriveAssetSlug(fullName: string): string | null {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const given = strip(parts[0]!).slice(0, 3).toLowerCase();
  const family = strip(parts[parts.length - 1]!).slice(0, 3).toLowerCase();
  if (given.length < 3 || family.length < 3) return null;
  return `${given}${family}01`;
}

/** Extract `arvlin01` from `…/drivers/A/ARVLIN01_Arvid_Lindblad/arvlin01.png`. */
export function assetSlugFromUrl(url: string): string | null {
  const match = /\/drivers\/[^/]+\/[^/]+\/([a-z0-9]+)\.png/i.exec(url);
  return match?.[1]?.toLowerCase() ?? null;
}

export function buildF1FaceUrl(
  seasonYear: number,
  teamName: string,
  assetSlug: string,
): string | null {
  const slug = teamMediaSlug(teamName);
  if (!slug) return null;
  const asset = `${seasonYear}${slug}${assetSlug}front.webp`;
  return `${F1_MEDIA_BASE}/${F1_FACE_TRANSFORM}/common/f1/${seasonYear}/${slug}/${assetSlug}/${asset}`;
}

async function isUsableImage(
  url: string,
  fetchImpl: HeadshotFetch,
): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      method: "HEAD",
      headers: { "user-agent": "ApexGrid/0.1", accept: "image/*" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) return false;
    const raw = response.headers.get("content-length");
    if (raw === null) return true;
    const length = Number(raw);
    return Number.isFinite(length) && length >= MIN_USABLE_BYTES;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function resolveOne(
  candidate: HeadshotCandidate,
  options: ResolveHeadshotsOptions & { fetchImpl: HeadshotFetch },
): Promise<string | null> {
  const openF1Url = candidate.openF1Url?.trim() || null;
  const assetSlug =
    (openF1Url ? assetSlugFromUrl(openF1Url) : null) ??
    deriveAssetSlug(candidate.fullName);

  // Prefer the 3col rendering of the wider OpenF1 bust, then 1col, then the
  // official 2026 front crop for drivers without an OpenF1 portrait.
  const openF1Candidates: string[] = [];
  if (openF1Url) {
    const highRes = highResPortraitUrl(openF1Url);
    if (highRes) openF1Candidates.push(highRes);
    openF1Candidates.push(openF1Url);
  }
  for (const url of openF1Candidates) {
    if (await isUsableImage(url, options.fetchImpl)) return url;
  }

  const officialUrl = assetSlug
    ? buildF1FaceUrl(options.seasonYear, candidate.teamName, assetSlug)
    : null;
  if (officialUrl && (await isUsableImage(officialUrl, options.fetchImpl))) {
    return officialUrl;
  }

  return null;
}

/** Key: uppercase three-letter acronym, value: usable portrait URL. */
export async function resolveDriverHeadshots(
  candidates: readonly HeadshotCandidate[],
  options: ResolveHeadshotsOptions,
): Promise<Map<string, string>> {
  const fetchImpl =
    options.fetchImpl ?? (globalThis.fetch as unknown as HeadshotFetch);
  const resolved = new Map<string, string>();

  for (let index = 0; index < candidates.length; index += CONCURRENCY) {
    const chunk = candidates.slice(index, index + CONCURRENCY);
    await Promise.all(
      chunk.map(async (candidate) => {
        const url = await resolveOne(candidate, {
          ...options,
          fetchImpl,
        });
        if (url) resolved.set(candidate.code.trim().toUpperCase(), url);
      }),
    );
  }

  return resolved;
}
