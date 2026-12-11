import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getWikipediaPortraits,
  wikiTitleKey,
  wikipediaTitleFromUrl,
} from "@/lib/wiki-media";

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => payload,
  };
}

describe("wikipediaTitleFromUrl", () => {
  it("extracts and decodes the page title", () => {
    expect(
      wikipediaTitleFromUrl("http://en.wikipedia.org/wiki/Mark_Webber"),
    ).toBe("Mark Webber");
    expect(
      wikipediaTitleFromUrl(
        "https://en.wikipedia.org/wiki/Sergio_P%C3%A9rez",
      ),
    ).toBe("Sergio Pérez");
    expect(wikipediaTitleFromUrl(null)).toBeNull();
  });
});

describe("getWikipediaPortraits", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves page images, strips tracking params and caches misses", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        query: {
          pages: {
            "1": {
              title: "Nico Rosberg",
              thumbnail: {
                source:
                  "https://thumb.wikimedia.org/wikipedia/commons/1/1b/Nico_Rosberg.jpg/500px-Nico_Rosberg.jpg?utm_source=test",
              },
            },
            "2": { title: "Mike Hawthorn" },
          },
          normalized: [{ from: "mike hawthorn", to: "Mike Hawthorn" }],
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const portraits = await getWikipediaPortraits([
      "Nico Rosberg",
      "Mike Hawthorn",
      "Mark Webber",
    ]);

    expect(portraits.get(wikiTitleKey("Nico Rosberg"))).toBe(
      "https://thumb.wikimedia.org/wikipedia/commons/1/1b/Nico_Rosberg.jpg/500px-Nico_Rosberg.jpg",
    );
    expect(portraits.get(wikiTitleKey("Mike Hawthorn"))).toBeUndefined();
    expect(portraits.get(wikiTitleKey("Mark Webber"))).toContain(
      "Mark_Webber",
    );

    // The second call is served by the 24 h cache.
    await getWikipediaPortraits(["Nico Rosberg", "Mike Hawthorn"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
