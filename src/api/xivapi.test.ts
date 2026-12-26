import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveItemName } from "./xivapi";

type SearchResult = { row_id: number; fields: { Name: string } };

function mockSearch(results: SearchResult[], next?: string) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(next === undefined ? { results } : { results, next }),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function row(id: number, name: string): SearchResult {
  return { row_id: id, fields: { Name: name } };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveItemName", () => {
  it("auto-picks an exact case-insensitive match over fuzzy ones", async () => {
    mockSearch([row(2, "Augmented Onion Helm"), row(1, "Onion Helm")]);
    const result = await resolveItemName("onion helm", new Set([1, 2]));
    expect(result).toEqual({
      status: "resolved",
      input: "onion helm",
      item: { id: 1, name: "Onion Helm" },
    });
  });

  it("reports unmarketable when the exact match is untradable, instead of resolving a different item", async () => {
    mockSearch([row(1, "Onion Helm"), row(2, "Red Onion Helm")]);
    const result = await resolveItemName("Onion Helm", new Set([2]));
    expect(result).toEqual({
      status: "unmarketable",
      input: "Onion Helm",
      name: "Onion Helm",
    });
  });

  it("resolves a single surviving fuzzy match", async () => {
    mockSearch([row(1, "Rarefied Iron Ore"), row(2, "Iron Ore Cluster")]);
    const result = await resolveItemName("rarefied iron", new Set([1]));
    expect(result).toMatchObject({ status: "resolved", item: { id: 1 } });
  });

  it("returns ambiguous with the truncation flag", async () => {
    mockSearch([row(1, "Cotton Boll"), row(2, "Cotton Yarn")], "cursor123");
    const result = await resolveItemName("cotton", new Set([1, 2]));
    expect(result).toMatchObject({ status: "ambiguous", truncated: true });
  });

  it("returns notFound when nothing matches", async () => {
    mockSearch([]);
    const result = await resolveItemName("zzzz");
    expect(result).toEqual({ status: "notFound", input: "zzzz" });
  });

  it("sanitizes curly apostrophes, quotes, and backslashes out of the query", async () => {
    const fetchMock = mockSearch([]);
    await resolveItemName('Weaver\u2019s "Test" \\ Name');
    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.get("query")).toBe(`Name~"Weaver's Test  Name"`);
  });

  it("matches exactly despite curly apostrophes in the input", async () => {
    mockSearch([row(1, "Weaver's Breeches"), row(2, "Weaver's Smock")]);
    const result = await resolveItemName("Weaver\u2019s Breeches", new Set([1, 2]));
    expect(result).toMatchObject({ status: "resolved", item: { id: 1 } });
  });

  it("throws on a non-OK response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    await expect(resolveItemName("anything")).rejects.toThrow("400");
  });
});
