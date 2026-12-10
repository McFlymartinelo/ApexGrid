import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { fetchJolpica } from "@/lib/jolpica/client";

const schema = z.object({
  MRData: z.object({
    DriverTable: z.object({
      Drivers: z.array(z.object({ driverId: z.string() })),
    }),
  }),
});

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => payload,
  };
}

describe("fetchJolpica pagination", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for 100 rows so drivers beyond Ergast's 30-row default are included", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        requested.push(url);
        return jsonResponse({
          MRData: {
            DriverTable: { Drivers: [{ driverId: "max_verstappen" }] },
          },
        });
      }),
    );

    const data = await fetchJolpica("2026/drivers.json", schema);

    expect(data.MRData.DriverTable.Drivers).toHaveLength(1);
    expect(requested).toEqual([
      "https://api.jolpi.ca/ergast/f1/2026/drivers.json?limit=100",
    ]);
  });

  it("keeps an explicit limit untouched", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        requested.push(url);
        return jsonResponse({
          MRData: { DriverTable: { Drivers: [] } },
        });
      }),
    );

    await fetchJolpica("circuits/monza/results/1.json?limit=50", schema);

    expect(requested).toEqual([
      "https://api.jolpi.ca/ergast/f1/circuits/monza/results/1.json?limit=50",
    ]);
  });
});
