import { useEffect, useRef, useState } from "react";
import type { ItemPrices, LowestPrice } from "../api/universalis";
import { marketUrl } from "../api/universalis";
import type { LineItem } from "../lib/items";
import { computeTotals } from "../lib/items";

interface Props {
  items: LineItem[];
  prices: Map<number, ItemPrices> | null;
  /** Item ids whose price query failed or was rejected by Universalis. */
  priceFailures: Set<number>;
  loading: boolean;
  displayWorld: (price: LowestPrice) => string;
  onPick: (input: string, id: number) => void;
}

function gil(n: number): string {
  return `${n.toLocaleString("en-US")} gil`;
}

function fallbackCopy(text: string): void {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } finally {
    textarea.remove();
  }
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    let next: "copied" | "failed" = "copied";
    try {
      // navigator.clipboard is undefined outside secure contexts.
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        fallbackCopy(text);
      }
    } catch {
      next = "failed";
    }
    setState(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 1200);
  }

  return (
    <button
      type="button"
      className="copy-button"
      onClick={() => void copy()}
      title={state === "failed" ? "Copy failed" : `Copy “${text}”`}
      aria-label={`Copy ${text}`}
    >
      {state === "idle" ? "⧉" : state === "copied" ? "✓" : "✕"}
    </button>
  );
}

function PriceCell({
  price,
  failed,
  loading,
  displayWorld,
}: {
  price: LowestPrice | null | undefined;
  failed: boolean;
  loading: boolean;
  displayWorld: (price: LowestPrice) => string;
}) {
  if (loading) return <td className="muted">…</td>;
  if (failed) return <td className="muted">query failed</td>;
  if (!price) return <td className="muted">—</td>;
  return (
    <td>
      <span className="price">{gil(price.price)}</span>{" "}
      <span className="world">{displayWorld(price)}</span>
    </td>
  );
}

function UnpricedRow({ item, message }: { item: LineItem; message: string }) {
  return (
    <tr>
      <td className="muted">“{item.input}”</td>
      <td className="muted" colSpan={2}>
        {message}
      </td>
    </tr>
  );
}

function TotalCell({ column, rows }: { column: { total: number; covered: number }; rows: number }) {
  if (column.covered === 0) return <td className="muted">—</td>;
  return (
    <td>
      {gil(column.total)}
      {column.covered < rows && (
        <span className="coverage">
          {column.covered} of {rows} items
        </span>
      )}
    </td>
  );
}

export function ResultsTable({
  items,
  prices,
  priceFailures,
  loading,
  displayWorld,
  onPick,
}: Props) {
  const totals = computeTotals(items, prices);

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
          if (item.chosen === null) {
            const message =
              item.status === "unmarketable"
                ? `“${item.resolvedName}” cannot be bought on the market board`
                : item.status === "error"
                  ? "name lookup failed — try again"
                  : "no marketable item found";
            return <UnpricedRow key={item.input} item={item} message={message} />;
          }
          const itemPrices = prices?.get(item.chosen.id);
          const failed = priceFailures.has(item.chosen.id);
          return (
            <tr key={item.input}>
              <td className="item-cell">
                {item.candidates.length > 1 ? (
                  <>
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
                      {item.truncated && (
                        <option disabled value="">
                          …more matches exist; type a fuller name
                        </option>
                      )}
                    </select>
                    <a
                      className="market-link"
                      href={marketUrl(item.chosen.id)}
                      target="_blank"
                      rel="noreferrer"
                      title={`View “${item.chosen.name}” on Universalis`}
                      aria-label={`View ${item.chosen.name} on Universalis`}
                    >
                      ↗
                    </a>
                  </>
                ) : (
                  <a href={marketUrl(item.chosen.id)} target="_blank" rel="noreferrer">
                    {item.chosen.name}
                  </a>
                )}
                {item.quantity > 1 && <span className="qty">×{item.quantity}</span>}
                <CopyButton text={item.chosen.name} />
              </td>
              <PriceCell
                price={itemPrices?.nq}
                failed={failed}
                loading={loading}
                displayWorld={displayWorld}
              />
              <PriceCell
                price={itemPrices?.hq}
                failed={failed}
                loading={loading}
                displayWorld={displayWorld}
              />
            </tr>
          );
        })}
      </tbody>
      {prices && !loading && totals.rows > 1 && (
        <tfoot>
          <tr>
            <td>Total</td>
            <TotalCell column={totals.nq} rows={totals.rows} />
            <TotalCell column={totals.hq} rows={totals.rows} />
          </tr>
        </tfoot>
      )}
    </table>
  );
}
