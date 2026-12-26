import { describe, expect, it } from "vitest";
import type { ItemPrices } from "../api/universalis";
import { computeTotals, parseItemLines, type LineItem } from "./items";

describe("parseItemLines", () => {
  it("parses plain lines with quantity 1", () => {
    expect(parseItemLines("Claro Walnut Lumber\nArcheo Kingdom Codex")).toEqual([
      { name: "Claro Walnut Lumber", quantity: 1 },
      { name: "Archeo Kingdom Codex", quantity: 1 },
    ]);
  });

  it("skips blank lines and trims whitespace", () => {
    expect(parseItemLines("  Iron Ore  \n\n   \n")).toEqual([
      { name: "Iron Ore", quantity: 1 },
    ]);
  });

  it("parses trailing quantities in x, ×, and * forms", () => {
    expect(parseItemLines("Iron Ore x2")).toEqual([{ name: "Iron Ore", quantity: 2 }]);
    expect(parseItemLines("Iron Ore ×3")).toEqual([{ name: "Iron Ore", quantity: 3 }]);
    expect(parseItemLines("Iron Ore *4")).toEqual([{ name: "Iron Ore", quantity: 4 }]);
    expect(parseItemLines("Iron Ore x 5")).toEqual([{ name: "Iron Ore", quantity: 5 }]);
  });

  it("parses leading quantities", () => {
    expect(parseItemLines("2x Iron Ore")).toEqual([{ name: "Iron Ore", quantity: 2 }]);
    expect(parseItemLines("12 x Iron Ore")).toEqual([{ name: "Iron Ore", quantity: 12 }]);
  });

  it("does not mistake numbers inside names for quantities", () => {
    expect(parseItemLines("Grade 2 Gemdraught of Mind")).toEqual([
      { name: "Grade 2 Gemdraught of Mind", quantity: 1 },
    ]);
  });

  it("merges duplicate names case-insensitively, summing quantities", () => {
    expect(parseItemLines("Iron Ore x2\niron ore\nIRON ORE x3")).toEqual([
      { name: "Iron Ore", quantity: 6 },
    ]);
  });

  it("clamps absurd quantities", () => {
    expect(parseItemLines("Iron Ore x999999")).toEqual([
      { name: "Iron Ore", quantity: 9999 },
    ]);
  });
});

function item(id: number, quantity: number): LineItem {
  return {
    input: `item-${id}`,
    quantity,
    status: "resolved",
    candidates: [{ id, name: `Item ${id}` }],
    chosen: { id, name: `Item ${id}` },
  };
}

describe("computeTotals", () => {
  const prices = new Map<number, ItemPrices>([
    [1, { itemId: 1, nq: { price: 100 }, hq: { price: 300 } }],
    [2, { itemId: 2, nq: { price: 10 }, hq: null }],
  ]);

  it("multiplies by quantity and reports coverage", () => {
    const totals = computeTotals([item(1, 2), item(2, 3)], prices);
    expect(totals.rows).toBe(2);
    expect(totals.nq).toEqual({ total: 230, covered: 2 });
    expect(totals.hq).toEqual({ total: 600, covered: 1 });
  });

  it("ignores unresolved rows and missing prices", () => {
    const unresolved: LineItem = {
      input: "nope",
      quantity: 5,
      status: "notFound",
      candidates: [],
      chosen: null,
    };
    const totals = computeTotals([item(1, 1), item(3, 1), unresolved], prices);
    expect(totals.rows).toBe(2);
    expect(totals.nq).toEqual({ total: 100, covered: 1 });
  });

  it("handles null prices", () => {
    const totals = computeTotals([item(1, 1)], null);
    expect(totals.rows).toBe(1);
    expect(totals.nq).toEqual({ total: 0, covered: 0 });
  });
});
