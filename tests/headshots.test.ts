import { describe, expect, it } from "vitest";

import {
  assetSlugFromUrl,
  buildF1FaceUrl,
  deriveAssetSlug,
  highResPortraitUrl,
  resolveDriverHeadshots,
  type HeadshotFetch,
} from "@/lib/headshots";

type FakeResource = { ok: boolean; length?: number };

function fakeFetch(resources: Record<string, FakeResource>): HeadshotFetch {
  return async (url) => {
    const resource = resources[url];
    if (!resource) {
      return {
        ok: false,
        headers: { get: () => null },
      };
    }
    return {
      ok: resource.ok,
      headers: {
        get: (name) =>
          name.toLowerCase() === "content-length" &&
          resource.length !== undefined
            ? String(resource.length)
            : null,
      },
    };
  };
}

const LIN_OPENF1 =
  "https://media.formula1.com/d_driver_fallback_image.png/content/dam/fom-website/drivers/A/ARVLIN01_Arvid_Lindblad/arvlin01.png.transform/1col/image.png";
const NOR_OPENF1 =
  "https://media.formula1.com/d_driver_fallback_image.png/content/dam/fom-website/drivers/L/LANNOR01_Lando_Norris/lannor01.png.transform/1col/image.png";
const HIR_OPENF1 =
  "https://media.formula1.com/d_driver_fallback_image.png/content/dam/fom-website/drivers/R/RYOHIR01_Ryo_Hirakawa/ryohir01.png.transform/1col/image.png";

const LIN_OFFICIAL = buildF1FaceUrl(2026, "Racing Bulls", "arvlin01")!;
const NOR_OFFICIAL = buildF1FaceUrl(2026, "McLaren", "lannor01")!;
const TSU_OFFICIAL = buildF1FaceUrl(2026, "Racing Bulls", "yuktsu01")!;
const HIR_OFFICIAL = buildF1FaceUrl(2026, "Haas F1 Team", "ryohir01")!;

describe("driver headshots", () => {
  it("builds the official head-and-shoulders F1 portrait URL", () => {
    expect(buildF1FaceUrl(2026, "Racing Bulls", "arvlin01")).toBe(
      "https://media.formula1.com/image/upload/c_fill,w_400,h_400,g_north/q_auto/common/f1/2026/racingbulls/arvlin01/2026racingbullsarvlin01front.webp",
    );
    expect(buildF1FaceUrl(2026, "Écurie inconnue", "x")).toBeNull();
  });

  it("extracts the asset slug and ignores the fallback prefix", () => {
    expect(assetSlugFromUrl(LIN_OPENF1)).toBe("arvlin01");
    expect(deriveAssetSlug("Rafael Camara")).toBe("rafcam01");
    expect(deriveAssetSlug("Andrea Kimi Antonelli")).toBe("andant01");
    expect(highResPortraitUrl(LIN_OPENF1)).toContain(".transform/3col/");
  });

  it("prefers the sharp 3col OpenF1 rendering when available", async () => {
    const highRes = highResPortraitUrl(LIN_OPENF1)!;
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "LIN",
          fullName: "Arvid Lindblad",
          teamName: "Racing Bulls",
          openF1Url: LIN_OPENF1,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [highRes]: { ok: true, length: 21_000 },
          [LIN_OPENF1]: { ok: true, length: 4_846 },
          [LIN_OFFICIAL]: { ok: true, length: 9_732 },
        }),
      },
    );

    expect(headshots.get("LIN")).toBe(highRes);
  });

  it("replaces a placeholder OpenF1 URL with the official portrait", async () => {
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "LIN",
          fullName: "Arvid Lindblad",
          teamName: "Racing Bulls",
          openF1Url: LIN_OPENF1,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [LIN_OPENF1]: { ok: true, length: 702 },
          [LIN_OFFICIAL]: { ok: true, length: 9732 },
        }),
      },
    );

    expect(headshots.get("LIN")).toBe(LIN_OFFICIAL);
  });

  it("prefers the wider OpenF1 1col portrait when it is usable", async () => {
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "LIN",
          fullName: "Arvid Lindblad",
          teamName: "Racing Bulls",
          openF1Url: LIN_OPENF1,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [LIN_OPENF1]: { ok: true, length: 4_846 },
          [LIN_OFFICIAL]: { ok: true, length: 9_732 },
        }),
      },
    );

    expect(headshots.get("LIN")).toBe(LIN_OPENF1);
  });

  it("derives the asset for drivers without any OpenF1 URL", async () => {
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "CAM",
          fullName: "Rafael Camara",
          teamName: "Haas F1 Team",
          openF1Url: null,
        },
        {
          code: "TSU",
          fullName: "Yuki Tsunoda",
          teamName: "Racing Bulls",
          openF1Url: null,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [buildF1FaceUrl(2026, "Haas F1 Team", "rafcam01")!]: {
            ok: true,
            length: 11_186,
          },
          [TSU_OFFICIAL]: { ok: true, length: 13_308 },
        }),
      },
    );

    expect(headshots.get("CAM")).toBe(
      buildF1FaceUrl(2026, "Haas F1 Team", "rafcam01"),
    );
    expect(headshots.get("TSU")).toBe(TSU_OFFICIAL);
  });

  it("keeps a valid OpenF1 URL when no official asset exists", async () => {
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "NOR",
          fullName: "Lando Norris",
          teamName: "McLaren",
          openF1Url: NOR_OPENF1,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [NOR_OFFICIAL]: { ok: false },
          [NOR_OPENF1]: { ok: true, length: 11_206 },
        }),
      },
    );

    expect(headshots.get("NOR")).toBe(NOR_OPENF1);
  });

  it("drops placeholders when no official asset exists", async () => {
    const headshots = await resolveDriverHeadshots(
      [
        {
          code: "HIR",
          fullName: "Ryo Hirakawa",
          teamName: "Haas F1 Team",
          openF1Url: HIR_OPENF1,
        },
      ],
      {
        seasonYear: 2026,
        fetchImpl: fakeFetch({
          [HIR_OFFICIAL]: { ok: false },
          [HIR_OPENF1]: { ok: true, length: 702 },
        }),
      },
    );

    expect(headshots.has("HIR")).toBe(false);
  });
});
