# Market Shopping List: FFXIV Multi-Item Price Search

**Live site:** <https://vauldamir.github.io/MarketShoppingList-Web/>

Web companion to the
[MarketShoppingList](https://github.com/Vauldamir/MarketShoppingList) Dalamud
plugin.

Search [Universalis](https://universalis.app) market-board prices for a whole
list of items at once — paste a gearset, pick a world, data center, or region,
and get the lowest NQ and HQ price per item with the world each listing is on,
plus totals.

Universalis's own site only searches one item at a time; this app uses its
public API, which accepts up to 100 item IDs per request.

## How it works

Everything runs in the browser — there is no backend.

1. Item names are resolved to IDs with the
   [XIVAPI v2](https://v2.xivapi.com) search endpoint
   (`/api/search?sheets=Item&query=Name~"..."`). An exact case-insensitive
   match wins; otherwise the best fuzzy match is picked and a dropdown offers
   the alternatives. Candidates are filtered to marketable items via
   Universalis `/api/v2/marketable`.
2. Lowest prices come from one call to
   `https://universalis.app/api/v2/aggregated/{scope}/{ids}` — roughly one
   request per search regardless of list size (chunked at 100 IDs).
3. World IDs are mapped to names via `/api/v2/worlds`, and the scope selector
   is populated from `/api/v2/data-centers`.

## Development

```sh
npm install
npm run dev    # local dev server
npm run build  # type-check + production build
npm run lint
```

Merging to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`.

The production build in `dist/` is fully static. To host it somewhere other
than `/MarketShoppingList-Web/`, change `base` in `vite.config.ts`.
