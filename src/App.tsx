import { useEffect, useRef, useState } from "react";
import "./App.css";
import type { DataCenter, ItemPrices, LowestPrice, World } from "./api/universalis";
import {
  fetchDataCenters,
  fetchLowestPrices,
  fetchMarketableIds,
  fetchWorlds,
} from "./api/universalis";
import { resolveItemName } from "./api/xivapi";
import type { LineItem } from "./components/ResultsTable";
import { ResultsTable } from "./components/ResultsTable";
import { parseScopeValue, ScopeSelector } from "./components/ScopeSelector";

const SCOPE_STORAGE_KEY = "ffxiv-price-search-scope";

const PLACEHOLDER = [
  "Paste item names, one per line, e.g.",
  "",
  "Archeo Kingdom Codex",
  "Grade 2 Gemdraught of Intelligence",
  "Claro Walnut Lumber",
].join("\n");

function App() {
  const [dataCenters, setDataCenters] = useState<DataCenter[]>([]);
  const [worlds, setWorlds] = useState<World[]>([]);
  const [scopeValue, setScopeValue] = useState(
    () => localStorage.getItem(SCOPE_STORAGE_KEY) ?? "region:North-America",
  );
  const [input, setInput] = useState("");
  const [items, setItems] = useState<LineItem[] | null>(null);
  const [prices, setPrices] = useState<Map<number, ItemPrices> | null>(null);
  const [resolving, setResolving] = useState(false);
  const [fetchingPrices, setFetchingPrices] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const marketableRef = useRef<Promise<Set<number>> | null>(null);

  useEffect(() => {
    Promise.all([fetchDataCenters(), fetchWorlds()])
      .then(([dcs, ws]) => {
        setDataCenters(dcs);
        setWorlds(ws);
      })
      .catch(() => setError("Could not load world list from Universalis."));
  }, []);

  useEffect(() => {
    localStorage.setItem(SCOPE_STORAGE_KEY, scopeValue);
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
      .then(({ prices: result }) => {
        if (!cancelled) setPrices(result);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setFetchingPrices(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chosenIdsKey, scopeValue]);

  async function handleSearch() {
    const names = [
      ...new Set(
        input
          .split("\n")
          .map((line) => line.trim())
          .filter((line) => line !== ""),
      ),
    ];
    if (names.length === 0) return;

    setResolving(true);
    setError(null);
    setItems(null);
    setPrices(null);
    try {
      marketableRef.current ??= fetchMarketableIds();
      const marketable = await marketableRef.current;
      const results = await Promise.all(
        names.map((name) => resolveItemName(name, marketable)),
      );
      setItems(
        results.map((r): LineItem => {
          switch (r.status) {
            case "resolved":
              return { input: r.input, status: r.status, candidates: [r.item], chosen: r.item };
            case "ambiguous":
              return {
                input: r.input,
                status: r.status,
                candidates: r.candidates,
                chosen: r.candidates[0],
              };
            case "notFound":
              return { input: r.input, status: r.status, candidates: [], chosen: null };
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
