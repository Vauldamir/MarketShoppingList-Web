const SEARCH_URL = "https://v2.xivapi.com/api/search";

export interface ItemCandidate {
  id: number;
  name: string;
}

export type ResolveResult =
  | { status: "resolved"; input: string; item: ItemCandidate }
  | {
      status: "ambiguous";
      input: string;
      candidates: ItemCandidate[];
      /** True when the search had more matches than one page returns. */
      truncated: boolean;
    }
  | { status: "unmarketable"; input: string; name: string }
  | { status: "notFound"; input: string };

interface SearchResponse {
  next?: string;
  results: Array<{
    row_id: number;
    fields: { Name?: string };
  }>;
}

/**
 * Normalize characters that break or miss the XIVAPI query syntax: curly
 * apostrophes (common when pasting from formatted text) become straight ones,
 * and double quotes / backslashes — query syntax, never part of item names —
 * are dropped.
 */
function sanitizeName(name: string): string {
  return name.replace(/[\u2018\u2019]/g, "'").replace(/["\u201C\u201D\\]/g, "");
}

async function searchItems(
  name: string,
): Promise<{ candidates: ItemCandidate[]; truncated: boolean }> {
  const params = new URLSearchParams({
    sheets: "Item",
    fields: "Name",
    query: `Name~"${sanitizeName(name)}"`,
    limit: "100",
  });
  const res = await fetch(`${SEARCH_URL}?${params}`);
  if (!res.ok) {
    throw new Error(`XIVAPI search failed (${res.status}) for "${name}"`);
  }
  const data = (await res.json()) as SearchResponse;
  return {
    candidates: data.results
      .filter((r) => typeof r.fields.Name === "string" && r.fields.Name !== "")
      .map((r) => ({ id: r.row_id, name: r.fields.Name as string })),
    truncated: typeof data.next === "string",
  };
}

/**
 * Resolve one item name to an ID. An exact case-insensitive match wins —
 * checked against ALL search results before the marketable filter, so an
 * exactly named but untradable item reports "unmarketable" instead of
 * silently resolving to a similarly named tradable one. Otherwise a single
 * fuzzy match is accepted; several are ambiguous; none is not found.
 */
export async function resolveItemName(
  input: string,
  marketable?: Set<number>,
): Promise<ResolveResult> {
  const { candidates: all, truncated } = await searchItems(input);
  if (all.length === 0) return { status: "notFound", input };

  const lower = sanitizeName(input).trim().toLowerCase();
  const isExact = (c: ItemCandidate) => c.name.toLowerCase() === lower;

  const candidates = marketable ? all.filter((c) => marketable.has(c.id)) : all;

  const exact = candidates.filter(isExact);
  if (exact.length === 1) return { status: "resolved", input, item: exact[0] };
  if (exact.length === 0) {
    const unmarketableExact = all.find(isExact);
    if (unmarketableExact) {
      return { status: "unmarketable", input, name: unmarketableExact.name };
    }
  }

  if (candidates.length === 0) return { status: "notFound", input };
  if (candidates.length === 1) return { status: "resolved", input, item: candidates[0] };
  return { status: "ambiguous", input, candidates, truncated };
}
