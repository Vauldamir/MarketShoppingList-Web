import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import type { DataCenter, ItemPrices, LowestPrice, World } from "./api/universalis";
import {
  fetchDataCenters,
  fetchLowestPrices,
  fetchMarketableIds,
  fetchWorlds,
} from "./api/universalis";
import { resolveItemName } from "./api/xivapi";
import type { LineItem } from "./lib/items";
import { mapPool, parseItemLines } from "./lib/items";
import { ResultsTable } from "./components/ResultsTable";
import { parseScopeValue, ScopeSelector } from "./components/ScopeSelector";

const SCOPE_STORAGE_KEY = "ffxiv-price-search-scope";
const DEFAULT_SCOPE = "region:North-America";
const LOOKUP_CONCURRENCY = 8;

const PLACEHOLDER = [
  "Paste item names, one per line; quantities like “x2” are understood, e.g.",
  "",
  "Archeo Kingdom Codex",
  "Grade 2 Gemdraught of Intelligence x3",
  "Claro Walnut Lumber",
].join("\n");

function readStoredScope(): string {
  // localStorage can throw when site storage is blocked.
  try {
    return localStorage.getItem(SCOPE_STORAGE_KEY) ?? DEFAULT_SCOPE;
  } catch {
    return DEFAULT_SCOPE;
  }
}

function App() {
  const [dataCenters, setDataCenters] = useState<DataCenter[]>([]);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [scopeValue, setScopeValue] = useState(readStoredScope);
  const [input, setInput] = useState("");
  const [items, setItems] = useState<LineItem[] | null>(null);
  const [prices, setPrices] = useState<Map<number, ItemPrices> | null>(null);
  const [priceFailures, setPriceFailures] = useState<Set<number>>(new Set());
  const [resolving, setResolving] = useState(false);
  const [fetchingPrices, setFetchingPrices] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const marketableRef = useRef<Promise<Set<number>> | null>(null);

  const loadReferenceData = useCallback(async (): Promise<void> => {
    const [dcs, ws] = await Promise.all([fetchDataCenters(), fetchWorlds()]);
    setDataCenters(dcs);
    setWorlds(ws);
  }, []);

  useEffect(() => {
    loadReferenceData().catch(() =>
      setError("Could not load world list from Universalis."),
    );
  }, [loadReferenceData]);

  useEffect(() => {
    try {
      localStorage.setItem(SCOPE_STORAGE_KEY, scopeValue);
    } catch {
      // Site storage blocked; the choice just won't persist.
    }
  }, [scopeValue]);

  const chosenIdsKey = (items ?? [])
    .filter((i) => i.chosen !== null)
    .map((i) => i.chosen!.id)
    .join(",");

  useEffect(() => {
    // handleSearch clears stale prices itself, so nothing to do without ids.
    if (chosenIdsKey === "") return;
    const ids = chosenIdsKey.split(",").map(Number);
    const { scope, name } = parseScopeValue(scopeValue);
    let cancelled = false;
    setFetchingPrices(true);
    setError(null);
    fetchLowestPrices(name, scope, ids)
      .then(({ prices: result, failedItems, errorItems }) => {
        if (cancelled) return;
        setPrices(result);
        setPriceFailures(new Set([...failedItems, ...errorItems]));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        // Clear instead of keeping the previous scope's prices on screen.
        setPrices(null);
        setPriceFailures(new Set());
        setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setFetchingPrices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chosenIdsKey, scopeValue]);

  async function handleSearch() {
    const lines = parseItemLines(input);
    if (lines.length === 0) return;

    setResolving(true);
    setError(null);
    setItems(null);
    setPrices(null);
    setPriceFailures(new Set());

    // Recover from a failed initial load of the world list.
    if (worlds.length === 0 || dataCenters.length === 0) {
      await loadReferenceData().catch(() => {});
    }

    try {
      if (marketableRef.current === null) {
        marketableRef.current = fetchMarketableIds().catch((e: unknown) => {
          // Don't cache the rejection, or every later search replays it.
          marketableRef.current = null;
          throw e;
        });
      }
      const marketable = await marketableRef.current;
      const results = await mapPool(lines, LOOKUP_CONCURRENCY, async (line) => {
        try {
          return { line, result: await resolveItemName(line.name, marketable) };
        } catch {
          return { line, result: null };
        }
      });
      setItems(
        results.map(({ line, result }): LineItem => {
          const base = { input: line.name, quantity: line.quantity };
          if (result === null) {
            return { ...base, status: "error", candidates: [], chosen: null };
          }
          switch (result.status) {
            case "resolved":
              return {
                ...base,
                status: result.status,
                candidates: [result.item],
                chosen: result.item,
              };
            case "ambiguous":
              return {
                ...base,
                status: result.status,
                candidates: result.candidates,
                chosen: result.candidates[0],
                truncated: result.truncated,
              };
            case "unmarketable":
              return {
                ...base,
                status: result.status,
                candidates: [],
                chosen: null,
                resolvedName: result.name,
              };
            case "notFound":
              return { ...base, status: result.status, candidates: [], chosen: null };
          }
        }),
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setResolving(false);
    }
  }

  function handlePick(inputName: string, id: number) {
    setItems(
      (prev) =>
        prev?.map((item) =>
          item.input === inputName
            ? { ...item, chosen: item.candidates.find((c) => c.id === id) ?? item.chosen }
            : item,
        ) ?? null,
    );
  }

  const { scope, name: scopeName } = parseScopeValue(scopeValue);
  const worldNames = new Map(worlds.map((w) => [w.id, w.name]));
  const worldDcNames = new Map(
    dataCenters.flatMap((dc) => dc.worlds.map((id) => [id, dc.name] as const)),
  );
  const displayWorld = (price: LowestPrice): string => {
    if (price.worldId === undefined) return scope === "world" ? scopeName : "";
    const world = worldNames.get(price.worldId) ?? `World ${price.worldId}`;
    // Region-wide results span several logical DCs; name the DC so the
    // user knows where to travel.
    const dc = scope === "region" ? worldDcNames.get(price.worldId) : undefined;
    return dc ? `${world} (${dc})` : world;
  };

  const ambiguousCount = items?.filter((i) => i.status === "ambiguous").length ?? 0;

  return (
    <main className="app">
      <header>
        <h1>FFXIV Multi-Item Price Search</h1>
        <p className="subtitle">
          Lowest market-board prices for a whole list of items at once, via{" "}
          <a href="https://universalis.app" target="_blank" rel="noreferrer">
            Universalis
          </a>
          .
        </p>
      </header>

      <section className="controls">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={PLACEHOLDER}
          rows={10}
          spellCheck={false}
        />
        <div className="actions">
          <ScopeSelector
            dataCenters={dataCenters}
            worlds={worlds}
            value={scopeValue}
            onChange={setScopeValue}
          />
          <button onClick={() => void handleSearch()} disabled={resolving || input.trim() === ""}>
            {resolving ? "Looking up items…" : "Search prices"}
          </button>
        </div>
      </section>

      {error && <p className="error">{error}</p>}

      {items && (
        <section className="results-section">
          {ambiguousCount > 0 && (
            <p className="hint">
              {ambiguousCount} name{ambiguousCount > 1 ? "s" : ""} matched several items — the best
              match was picked; use the dropdown to change it.
            </p>
          )}
          <ResultsTable
            items={items}
            prices={prices}
            priceFailures={priceFailures}
            loading={fetchingPrices}
            displayWorld={displayWorld}
            onPick={handlePick}
          />
        </section>
      )}

      <footer>
        <p>
          Market data from{" "}
          <a href="https://universalis.app" target="_blank" rel="noreferrer">
            Universalis
          </a>
          , item lookup via{" "}
          <a href="https://v2.xivapi.com" target="_blank" rel="noreferrer">
            XIVAPI
          </a>
          . Prices are per unit and only as fresh as the latest crowdsourced upload.
        </p>
      </footer>
    </main>
  );
}

export default App;
