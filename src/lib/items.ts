import type { ItemPrices } from "../api/universalis";
import type { ItemCandidate } from "../api/xivapi";

export interface ParsedLine {
  name: string;
  quantity: number;
}

const LEADING_QTY = /^(\d+)\s*[x×]\s+(.+)$/i;
const TRAILING_QTY = /^(.+?)\s*[x×*]\s*(\d+)$/i;
const MAX_QUANTITY = 9999;

/**
 * Parse pasted lines into item names with quantities. Supports "2x Name",
 * "Name x2", "Name ×2" and "Name *2". Lines naming the same item (case
 * insensitive) are merged by summing their quantities; the first spelling
 * is kept for display.
 */
export function parseItemLines(text: string): ParsedLine[] {
  const merged = new Map<string, ParsedLine>();
  for (const raw of text.split("\n")) {
    let name = raw.trim();
    if (name === "") continue;
    let quantity = 1;

    const leading = LEADING_QTY.exec(name);
    const trailing = leading === null ? TRAILING_QTY.exec(name) : null;
    if (leading !== null) {
      quantity = Number(leading[1]);
      name = leading[2].trim();
    } else if (trailing !== null) {
      quantity = Number(trailing[2]);
      name = trailing[1].trim();
    }
    quantity = Math.min(Math.max(quantity, 1), MAX_QUANTITY);

    const key = name.toLowerCase();
    const existing = merged.get(key);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + quantity, MAX_QUANTITY);
    } else {
      merged.set(key, { name, quantity });
    }
  }
  return [...merged.values()];
}

export interface LineItem {
  input: string;
  quantity: number;
  status: "resolved" | "ambiguous" | "unmarketable" | "notFound" | "error";
  candidates: ItemCandidate[];
  chosen: ItemCandidate | null;
  /** Ambiguous only: the search had more matches than were returned. */
  truncated?: boolean;
  /** Unmarketable only: the exact item name that cannot be traded. */
  resolvedName?: string;
}

/** Run `fn` over `inputs` with at most `limit` requests in flight. */
export async function mapPool<T, R>(
  inputs: T[],
  limit: number,
  fn: (input: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(inputs.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < inputs.length) {
      const i = next++;
      results[i] = await fn(inputs[i]);
    }
  }
  const workers = Array.from({ length: Math.min(limit, inputs.length) }, worker);
  await Promise.all(workers);
  return results;
}

export interface ColumnTotal {
  /** Sum of price × quantity over covered rows. */
  total: number;
  /** Rows that had a price in this column. */
  covered: number;
}

export interface Totals {
  /** Rows that resolved to an item (the denominator for coverage). */
  rows: number;
  nq: ColumnTotal;
  hq: ColumnTotal;
}

export function computeTotals(
  items: LineItem[],
  prices: Map<number, ItemPrices> | null,
): Totals {
  const totals: Totals = {
    rows: 0,
    nq: { total: 0, covered: 0 },
    hq: { total: 0, covered: 0 },
  };
  for (const item of items) {
    if (item.chosen === null) continue;
    totals.rows += 1;
    const itemPrices = prices?.get(item.chosen.id);
    if (itemPrices?.nq) {
      totals.nq.total += itemPrices.nq.price * item.quantity;
      totals.nq.covered += 1;
    }
    if (itemPrices?.hq) {
      totals.hq.total += itemPrices.hq.price * item.quantity;
      totals.hq.covered += 1;
    }
  }
  return totals;
}
