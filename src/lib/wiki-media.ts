/**
 * Portraits of retired drivers, resolved through Wikipedia's public API.
 * Jolpica links every driver to his Wikipedia page; `pageimages` returns the
 * lead image, which is a real photo for most retired drivers. Free-licensed
 * images are served from `thumb.wikimedia.org`.
 */

const API_URL = "https://en.wikipedia.org/w/api.php";
const USER_AGENT =
  process.env.WIKIPEDIA_USER_AGENT ??
  "ApexGrid/0.1 (Formula 1 history sheets)";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TITLES_PER_REQUEST = 20;

type CacheEntry = { url: string | null; expiresAt: number };

const cache = new Map<string, CacheEntry>();

/**
 * English Wikipedia has no lead image for a few drivers (copyright). These
 * curated Commons portraits fill the gap.
 */
const PORTRAIT_OVERRIDES: Record<string, string> = {
  "mark webber":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Mark_Webber_2014_WEC_Fuji.jpg/500px-Mark_Webber_2014_WEC_Fuji.jpg",
  "mark webber (racing driver)":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Mark_Webber_2014_WEC_Fuji.jpg/500px-Mark_Webber_2014_WEC_Fuji.jpg",
  // 2026 event portraits are not very F1; keep the 2009 title season instead.
  "jenson button":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/65/Jenson_Button_2009_Turkey_2.jpg/500px-Jenson_Button_2009_Turkey_2.jpg",
};

function stripQuery(url: string): string {
  return url.split("?")[0]!;
}

export function wikiTitleKey(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extract `Mark Webber` from `https://en.wikipedia.org/wiki/Mark_Webber`. */
export function wikipediaTitleFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = /\/wiki\/([^#?]+)/.exec(url);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).replace(/_/g, " ");
  } catch {
    return null;
  }
}

type PageImageResponse = {
  query?: {
    pages?: Record<
      string,
      { title?: string; thumbnail?: { source?: string } }
    >;
    normalized?: Array<{ from?: string; to?: string }>;
    redirects?: Array<{ from?: string; to?: string }>;
  };
};

/**
 * Resolve lead images for up to 20+ page titles. Results (including misses)
 * are cached for 24 h so a season sheet does not hit Wikipedia every time.
 */
export async function getWikipediaPortraits(
  titles: readonly string[],
): Promise<Map<string, string>> {
  const portraits = new Map<string, string>();
  const now = Date.now();
  const missing: string[] = [];
  const seen = new Set<string>();

  for (const title of titles) {
    const key = wikiTitleKey(title);
    if (seen.has(key)) continue;
    seen.add(key);

    const override = PORTRAIT_OVERRIDES[key];
    if (override) {
      cache.set(key, { url: override, expiresAt: now + CACHE_TTL_MS });
      portraits.set(key, override);
      continue;
    }

    const cached = cache.get(key);
    if (cached && cached.expiresAt > now) {
      if (cached.url) portraits.set(key, cached.url);
      continue;
    }

    missing.push(title);
  }

  for (let index = 0; index < missing.length; index += MAX_TITLES_PER_REQUEST) {
    const chunk = missing.slice(index, index + MAX_TITLES_PER_REQUEST);
    try {
      const params = new URLSearchParams({
        action: "query",
        format: "json",
        formatversion: "1",
        prop: "pageimages",
        piprop: "thumbnail",
        pithumbsize: "400",
        redirects: "1",
        titles: chunk.join("|"),
      });
      const response = await fetch(`${API_URL}?${params.toString()}`, {
        headers: { "user-agent": USER_AGENT, accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) throw new Error("WIKIPEDIA_UNAVAILABLE");
      const data = (await response.json()) as PageImageResponse;

      const byTitle = new Map<string, string | null>();
      for (const page of Object.values(data.query?.pages ?? {})) {
        if (!page.title) continue;
        byTitle.set(
          wikiTitleKey(page.title),
          page.thumbnail?.source ? stripQuery(page.thumbnail.source) : null,
        );
      }

      const aliases = new Map<string, string>();
      for (const entry of data.query?.normalized ?? []) {
        if (entry.from && entry.to) {
          aliases.set(wikiTitleKey(entry.from), wikiTitleKey(entry.to));
        }
      }
      for (const entry of data.query?.redirects ?? []) {
        if (entry.from && entry.to) {
          aliases.set(wikiTitleKey(entry.from), wikiTitleKey(entry.to));
        }
      }

      for (const title of chunk) {
        const key = wikiTitleKey(title);
        const target = aliases.get(key) ?? key;
        const url = byTitle.get(target) ?? byTitle.get(key) ?? null;
        cache.set(key, { url, expiresAt: now + CACHE_TTL_MS });
        if (url) portraits.set(key, url);
      }
    } catch {
      // Leave the current call without photos; the next open retries.
    }
  }

  return portraits;
}
