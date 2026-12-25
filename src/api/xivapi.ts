const SEARCH_URL = "https://v2.xivapi.com/api/search";

export interface ItemCandidate {
  id: number;
  name: string;
}

export type ResolveResult =
  | { status: "resolved"; input: string; item: ItemCandidate }
  | { status: "ambiguous"; input: string; candidates: ItemCandidate[] }
  | { status: "notFound"; input: string };

interface SearchResponse {
  results: Array<{
    row_id: number;
    fields: { Name?: string };
  }>;
}

async function searchItems(name: string): Promise<ItemCandidate[]> {
  // Double quotes would break the query syntax; item names never contain them.
  const sanitized = name.replace(/"/g, "");
  const params = new URLSearchParams({
    sheets: "Item",
    fields: "Name",
    query: `Name~"${sanitized}"`,
    limit: "30",
  });
  const res = await fetch(`${SEARCH_URL}?${params}`);
  if (!res.ok) {
    throw new Error(`XIVAPI search failed (${res.status}) for "${name}"`);
  }
  const data = (await res.json()) as SearchResponse;
  return data.results
    .filter((r) => typeof r.fields.Name === "string" && r.fields.Name !== "")
    .map((r) => ({ id: r.row_id, name: r.fields.Name as string }));
}

/**
 * Resolve one item name to an ID. An exact case-insensitive match wins;
 * a single fuzzy match is accepted; anything else is ambiguous or not found.
 * When `marketable` is given, unmarketable candidates are dropped first.
 */
export async function resolveItemName(
  input: string,
  marketable?: Set<number>,
): Promise<ResolveResult> {
  let candidates = await searchItems(input);
  if (marketable) {
    candidates = candidates.filter((c) => marketable.has(c.id));
  }

  if (candidates.length === 0) return { status: "notFound", input };

  const lower = input.trim().toLowerCase();
  const exact = candidates.filter((c) => c.name.toLowerCase() === lower);
  if (exact.length === 1) {
    return { status: "resolved", input, item: exact[0] };
  }
  if (candidates.length === 1) {
    return { status: "resolved", input, item: candidates[0] };
  }
  return { status: "ambiguous", input, candidates };
}
