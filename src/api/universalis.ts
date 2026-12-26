const BASE = "https://universalis.app/api/v2";

export interface World {
  id: number;
  name: string;
}

export interface DataCenter {
  name: string;
  region: string;
  worlds: number[];
}

/** Scope of a market query: a single world, a data center, or a whole region. */
export type Scope = "world" | "dc" | "region";

interface AggregatedPricePoint {
  price: number;
  worldId?: number;
}

interface AggregatedMinListing {
  world?: AggregatedPricePoint;
  dc?: AggregatedPricePoint;
  region?: AggregatedPricePoint;
}

interface AggregatedResult {
  itemId: number;
  nq: { minListing: AggregatedMinListing };
  hq: { minListing: AggregatedMinListing };
}

interface AggregatedResponse {
  results: AggregatedResult[];
  failedItems: number[];
}

export interface LowestPrice {
  price: number;
  worldId?: number;
}

export interface ItemPrices {
  itemId: number;
  nq: LowestPrice | null;
  hq: LowestPrice | null;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Universalis request failed (${res.status}) for ${url}`);
  }
  return res.json() as Promise<T>;
}

export function fetchWorlds(): Promise<World[]> {
  return getJson<World[]>(`${BASE}/worlds`);
}

export function fetchDataCenters(): Promise<DataCenter[]> {
  return getJson<DataCenter[]>(`${BASE}/data-centers`);
}

export async function fetchMarketableIds(): Promise<Set<number>> {
  const ids = await getJson<number[]>(`${BASE}/marketable`);
  return new Set(ids);
}

const MAX_IDS_PER_REQUEST = 100;

function pickScope(
  listing: AggregatedMinListing,
  scope: Scope,
): LowestPrice | null {
  const point = listing[scope];
  if (!point || typeof point.price !== "number") return null;
  return { price: point.price, worldId: point.worldId };
}

export interface PriceFetchResult {
  prices: Map<number, ItemPrices>;
  /** Ids Universalis itself rejected. */
  failedItems: number[];
  /** Ids whose request failed (network or server error); retryable. */
  errorItems: number[];
}

/**
 * Fetch the lowest current NQ/HQ listing per item within the given scope.
 * `scopeName` is a world, data center, or region name as Universalis spells it
 * (e.g. "Gilgamesh", "Aether", "North-America"). A failed chunk does not
 * discard the others: its ids are reported in `errorItems`. Throws only when
 * every chunk failed.
 */
export async function fetchLowestPrices(
  scopeName: string,
  scope: Scope,
  itemIds: number[],
): Promise<PriceFetchResult> {
  const prices = new Map<number, ItemPrices>();
  const failedItems: number[] = [];
  const errorItems: number[] = [];
  let lastError: unknown = null;

  for (let i = 0; i < itemIds.length; i += MAX_IDS_PER_REQUEST) {
    const chunk = itemIds.slice(i, i + MAX_IDS_PER_REQUEST);
    const url = `${BASE}/aggregated/${encodeURIComponent(scopeName)}/${chunk.join(",")}`;
    let data: AggregatedResponse;
    try {
      data = await getJson<AggregatedResponse>(url);
    } catch (e: unknown) {
      errorItems.push(...chunk);
      lastError = e;
      continue;
    }
    for (const result of data.results) {
      prices.set(result.itemId, {
        itemId: result.itemId,
        nq: pickScope(result.nq?.minListing ?? {}, scope),
        hq: pickScope(result.hq?.minListing ?? {}, scope),
      });
    }
    failedItems.push(...(data.failedItems ?? []));
  }

  if (errorItems.length === itemIds.length && lastError !== null) {
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }
  return { prices, failedItems, errorItems };
}

export function marketUrl(itemId: number): string {
  return `https://universalis.app/market/${itemId}`;
}
