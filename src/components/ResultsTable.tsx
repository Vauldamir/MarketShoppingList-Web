import { useEffect, useRef, useState } from "react";
import type { ItemPrices, LowestPrice } from "../api/universalis";
import { marketUrl } from "../api/universalis";
import type { ItemCandidate } from "../api/xivapi";

export interface LineItem {
  input: string;
  status: "resolved" | "ambiguous" | "notFound";
  candidates: ItemCandidate[];
  chosen: ItemCandidate | null;
}

interface Props {
  items: LineItem[];
  prices: Map<number, ItemPrices> | null;
  loading: boolean;
  displayWorld: (price: LowestPrice) => string;
  onPick: (input: string, id: number) => void;
}

function gil(n: number): string {
  return `${n.toLocaleString("en-US")} gil`;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1200);
  }

  return (
    <button
      type="button"
      className="copy-button"
      onClick={() => void copy()}
      title={`Copy “${text}”`}
      aria-label={`Copy ${text}`}
    >
      {copied ? "✓" : "⧉"}
    </button>
  );
}

function PriceCell({
  price,
  loading,
  displayWorld,
}: {
  price: LowestPrice | null | undefined;
  loading: boolean;
  displayWorld: (price: LowestPrice) => string;
}) {
  if (loading) return <td className="muted">…</td>;
  if (!price) return <td className="muted">—</td>;
  return (
    <td>
      <span className="price">{gil(price.price)}</span>{" "}
      <span className="world">{displayWorld(price)}</span>
    </td>
  );
}

export function ResultsTable({ items, prices, loading, displayWorld, onPick }: Props) {
  const priced = items.filter((i) => i.chosen !== null);
  const nqTotal = priced.reduce(
    (sum, i) => sum + (prices?.get(i.chosen!.id)?.nq?.price ?? 0),
    0,
  );
  const hqTotal = priced.reduce(
    (sum, i) => sum + (prices?.get(i.chosen!.id)?.hq?.price ?? 0),
    0,
  );

  return (
    <table className="results">
      <thead>
        <tr>
          <th>Item</th>
          <th>Lowest NQ</th>
          <th>Lowest HQ</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          if (!item.chosen) {
            return (
              <tr key={item.input}>
                <td className="muted">“{item.input}”</td>
                <td className="muted not-found" colSpan={2}>
                  no marketable item found
                </td>
              </tr>
            );
          }
          const itemPrices = prices?.get(item.chosen.id);
          return (
            <tr key={item.input}>
              <td className="item-cell">
                {item.candidates.length > 1 ? (
                  <select
                    className="candidate-picker"
                    value={item.chosen.id}
                    onChange={(e) => onPick(item.input, Number(e.target.value))}
                    aria-label={`Match for ${item.input}`}
                  >
                    {item.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <a href={marketUrl(item.chosen.id)} target="_blank" rel="noreferrer">
                    {item.chosen.name}
                  </a>
                )}
                <CopyButton text={item.chosen.name} />
              </td>
              <PriceCell price={itemPrices?.nq} loading={loading} displayWorld={displayWorld} />
              <PriceCell price={itemPrices?.hq} loading={loading} displayWorld={displayWorld} />
            </tr>
          );
        })}
      </tbody>
      {prices && !loading && priced.length > 1 && (
        <tfoot>
          <tr>
            <td>Total</td>
            <td>{nqTotal > 0 ? gil(nqTotal) : "—"}</td>
            <td>{hqTotal > 0 ? gil(hqTotal) : "—"}</td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}
