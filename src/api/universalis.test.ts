import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchLowestPrices } from "./universalis";

function aggregatedResponse(ids: number[]) {
  return {
    results: ids.map((itemId) => ({
      itemId,
      nq: { minListing: { dc: { price: itemId * 10, worldId: 63 } } },
      hq: { minListing: {} },
    })),
    failedItems: [],
  };
}

function idsFromUrl(url: string): number[] {
  const last = new URL(url).pathname.split("/").pop() ?? "";
  return last.split(",").map(Number);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchLowestPrices", () => {
  it("picks the price for the requested scope and leaves missing qualities null", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(aggregatedResponse([7])),
      }),
    );
    const { prices } = await fetchLowestPrices("Aether", "dc", [7]);
    expect(prices.get(7)).toEqual({
      itemId: 7,
      nq: { price: 70, worldId: 63 },
      hq: null,
    });
  });

  it("chunks requests at 100 ids", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(aggregatedResponse(idsFromUrl(url))),
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const ids = Array.from({ length: 150 }, (_, i) => i + 1);
    const { prices, errorItems } = await fetchLowestPrices("Aether", "dc", ids);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(idsFromUrl(fetchMock.mock.calls[0][0] as string)).toHaveLength(100);
    expect(idsFromUrl(fetchMock.mock.calls[1][0] as string)).toHaveLength(50);
    expect(prices.size).toBe(150);
    expect(errorItems).toEqual([]);
  });

  it("keeps successful chunks when another chunk fails", async () => {
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        call += 1;
        if (call === 2) return Promise.reject(new Error("network down"));
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve(aggregatedResponse(idsFromUrl(url))),
        });
      }),
    );

    const ids = Array.from({ length: 150 }, (_, i) => i + 1);
    const { prices, errorItems } = await fetchLowestPrices("Aether", "dc", ids);
    expect(prices.size).toBe(100);
    expect(errorItems).toEqual(ids.slice(100));
  });

  it("throws when every chunk fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    await expect(fetchLowestPrices("Aether", "dc", [1, 2])).rejects.toThrow(
      "network down",
    );
  });

  it("reports ids Universalis rejected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ results: [], failedItems: [9999999] }),
      }),
    );
    const { failedItems } = await fetchLowestPrices("Aether", "dc", [9999999]);
    expect(failedItems).toEqual([9999999]);
  });
});
