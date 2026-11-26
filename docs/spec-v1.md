# Attribute Charts — spec v1

Status: draft for approval (2026-11-25). Nothing is built yet.

## 1. Data source: `Name::` blocks, not harcs

Measured 2026-11-25:

- `[:find (count ?h) :where [?h :harc/a _]]` returns nothing in **svy** and **notes**, both over the Local API and inside the live Roam Desktop window (CDP :9223). Harcs are not derived in these graphs yet.
- Plain blocks have the data: 132 `HRV::`, 136 `Recovery::`, 115 `RHR::`, 117 `Sleep::`, 119 `Day strain::` blocks on daily pages.

So v1 reads source blocks. It is read-only: no `data.block.*`, no `:harc/*`, `:entity/attrs` or `:attr/proxy` writes.

Query (one per attribute per refresh):

```clojure
[:find ?s ?page-uid ?edit-time ?parent-uid
 :in $ ?name
 :where [?a :node/title ?name]
        [?b :block/refs ?a]          ; indexed reverse ref, not a string scan
        [?b :block/string ?s]
        [?b :block/page ?pg] [?pg :log/id _] [?pg :block/uid ?page-uid]
        [(get-else $ ?b :edit/time 0) ?edit-time]
        [?par :block/children ?b] [?par :block/uid ?parent-uid]]
```

Then keep only rows whose string matches `^\s*<Name>::` (case-sensitive on the page title). `:block/refs` also returns blocks that merely mention `[[HRV]]`: 139 ref rows vs 135 real attribute blocks.

Cost measured live: about 40-100 ms per attribute, once per chart mount (cached, see §6). Nothing runs on keystrokes.

Harc path: later. If `:harc/a` ever returns rows, v2 can switch to the `:harc/_a` walk from the docs, with `:harc/v-string` as the value. v1 does not probe for it.

## 2. Which date a value belongs to

1. If the attribute block's **direct parent** references exactly one daily page, use that date. WHOOP writes `[[WHOOP]] Status for [[May 3rd, 2026]]` on the May 4 page; the value belongs to May 3.
2. Otherwise the date of the page the block is on (`:log/id` page, uid `MM-DD-YYYY`).
3. Blocks on non-daily pages are ignored with `pages daily` (the default); `pages all` uses §2a.

Daily uid → date by parsing `MM-DD-YYYY` in local time; parent ref → date by `roamAlphaAPI.util.pageTitleToDate`.

**Several values on one date: the most recently edited block wins.** Real cases: May 8 has `Day strain:: 4.2` (morning) and `14.1` (evening); Aug 4 has the value copied into eight notes blocks. Latest `:edit/time` picks the evening import.

## 3. Value parsing

Take the text after the first `::`, then:

| Raw tail | Default number | `num 2` |
|---|---|---|
| `28.3 ms` | 28.3 | — |
| `75` | 75 | — |
| `71% (yellow)` | 71 | — |
| `62 bpm` | 62 | — |
| `71% - 8.90h` | 71 | 8.90 |
| `71% — 8.90h` (em dash) | 71 | 8.90 |
| `3.9 — Day strain:: 3.9` (bad copy) | 3.9 | — |
| `pending — WHOOP hasn't…`, `unavailable (…)` | skipped | skipped |

Rule: numbers are `-?\d+(?:[.,]\d+)?` (comma decimal accepted), in order of appearance; `num N` picks the Nth (default 1). The unit is the text right after the chosen number (`ms`, `%`, `bpm`, `h`); the most common unit becomes the axis label. Only the part before a second `Name::` is read. A tail with no Nth number is skipped and counted.

Out of scope for v1: durations like `7:42`, refs as values (`[[Jane]]`), categorical values, sums of several numbers.

## 4. Block syntax

```
{{plot: HRV}}
{{plot: HRV 90d}}
{{plot: Sleep 90d num 2 line}}
{{plot: [[Day strain]] 12w bar avg 7}}
{{plot: HRV, RHR 90d line}}
{{plot: Weight all pages all}}
{{plot: [[Bench press]] 1y dots in [[Workout Sessions/]]}}
```

Decided 2026-11-25 (Svy): component for any attribute, many charts per page, interactive. Record 2026-11-25: `chart` collides with Roam's native chart component; renamed to `plot`.

- Roam renders `{{plot: …}}` as `button.rm-xparser-default-plot`.
- Attributes: one or more names separated by commas (max 4 series). Each is bare text or `[[Name]]` (needed for names with spaces or digits... bare multi-word names also work up to the first option token). A trailing `::` is tolerated.
- Range: `Nd`, `Nw`, `Nm` (30 days), `Ny`, `all`; `last` before it is ignored. Window ends today, inclusive. Default `30d` (settings).
- Kind: `spark` (default, inline ~120×24, last value after it), `line`, `area`, `bar`, `dots`. Non-spark kinds take block width × 160 px with axes.
- `num N`: which number in the tail (§3), applies to every series.
- `avg N`: draw an N-point trailing mean over the series (line/area/dots/bar); raw points stay visible but muted.
- `pages daily` (default) or `pages all` (§2a).
- `in [[Prefix]]`: only blocks on pages whose title starts with Prefix (case-sensitive). Implies `pages all`.
- `stats`: one muted line under the chart per series: `HRV min 24.3 · avg 33.6 · max 48.2 · n 57`. Values use the series' display precision (max decimals seen, capped at 2; integer series show avg to 1 decimal); the same precision applies to the last-value label and readout.
- `scale own` (default when units differ) or `scale shared` (default when all units match): y-axis per series vs one shared axis. With own scales, each series is drawn normalized to its own min/max and its axis labels are in its color.
- Tokens are case-insensitive and order-free after the names. Unknown tokens are an error (§5).

## 2a. Dates for `pages all`

Resolution order for a block not on a daily page (and the same steps 1-2 for daily blocks):
1. Direct parent references exactly one daily page → that date.
2. The block's own tail references exactly one daily page (`Weight:: 200 lb [[November 3rd, 2026]]`) → that date; the ref is removed before number parsing.
3. Block is on a daily page → page date.
4. A `Date::` sibling attribute block (same parent) whose tail references one daily page → that date.
5. Otherwise the block's `:create/time`, at local midnight.
Same-date rule unchanged: latest `:edit/time` wins per series per date.

The `pages all` query drops `[?pg :log/id _]` and also pulls `:create/time`, the page title, and the parent's children strings (for step 4). Result rows are filtered by `in` prefix before parsing.

## 4a. Interaction

- Hover (pointer, touch tap) on a non-spark chart: vertical crosshair snapped to the nearest date, one readout box listing each series' value (`Nov 21 · HRV 35.3 ms · RHR 52 bpm`). Spark: native `<title>` per point only.
- Click anywhere in the plot area (or the readout): open the point the crosshair snaps to (first visible series with a point on that date) in the right sidebar. Shift-click: open it in the main window.
- Legend (multi-series): click a name to hide/show that series; state is per chart, not saved.
- Keyboard: none. The chart is not focusable in v1 (no keydown handlers anywhere).
- Refresh is the palette command only; clicking empty chart area does nothing.
- Line, area and avg paths break wherever the gap between consecutive points exceeds max(3 × median gap, 2 days). Area fills each segment separately.

## 4b. Many charts on one page

- Mount is lazy: an IntersectionObserver renders a chart when it comes within 200 px of the viewport; off-screen charts hold only their sized frame.
- Queries are cached per (attribute, pages-mode, prefix) for 60 s and de-duplicated while in flight, so ten HRV charts make one query.
- Pointer listeners live on each chart's root only, are passive, and do nothing until the pointer is over that chart.

## 5. States

| State | Shows |
|---|---|
| Loading (first query) | the chart frame at its final size, empty, so nothing jumps |
| Data | the chart; `<title>` per point (`Nov 21, 2026 · 35.3 ms`), no hover JS |
| Fewer than 2 points | the single value as text: `HRV 28.3 ms (Nov 25)` |
| Empty | muted `HRV · no values in last 90d` |
| Some tails skipped | small muted `3 skipped` after the chart; hover lists the raw tails |
| No page named `HRV` | `plot: no page [[HRV]]` |
| Bad syntax | `plot: unknown option "9od"` and the raw text |
| Query or render error | `plot: error` with the message in `title`; logged once to console. Never throws into Roam's render. |

## 6. Rendering, freshness, cost

- Discovery: one `MutationObserver` on the main and sidebar roots, looking only at **added** nodes for `button.rm-xparser-default-plot` (battle rule 1: no debounced document scan). Mount the SVG beside the button, hide the button with an extension-scoped class. The block string from Datascript is the source of truth, not the button's text.
- Edit mode: Roam replaces the rendered block with a textarea; the chart goes with it. Nothing listens to the textarea.
- Freshness: a query result is cached per attribute for 60 s and shared by every chart of that attribute. A chart re-queries when Roam re-renders its block (after you edit it), when you click the chart, and on the palette command. No pull watches in v1; WHOOP data changes twice a day.
- Keystroke cost: zero keydown/input/selectionchange listeners, one palette command, no slash command. CSS scoped under `.rac-root`.
- Teardown: observer, mounted nodes, click listeners and the command are all owned by the template's lifecycle; unload restores every hidden button.

## 7. Theme

- Strokes and text use `currentColor` from the block, so they follow the theme's text color without reading any theme variables.
- Accent and grid colors come from two tokens with light and dark values. Dark is chosen by: host marker (`html.bp3-dark`, `body.rm-dark-theme`, `body.roam-body.dark`, `body.bt-theme-dark`) → measured luminance of the first ancestor with a non-transparent background (walks up to `<body>`, which is what Roam paints) → light. `prefers-color-scheme` is not used.
- Resolved once per mount and again when the `class` attribute on `<html>` or `<body>` changes (one attribute observer, no polling).

## 8. Command and settings

- Palette: **Attribute Charts: Refresh all charts** (clears the cache and re-queries every mounted chart). That is the one command.
- Settings panel: default range (`30d`), default kind (`spark`). Nothing sensitive is stored.

## 9. Tests (before any live install)

- Unit: syntax parser (all forms above plus typos), value parser (every row of §3 from real svy strings), date resolution (parent ref beats page date; latest edit wins), range math across month and DST edges.
- SVG builder: point count, min/max, empty and single-point states, deterministic output.
- Headless: fake `roamAlphaAPI` + built `extension.js`; mount, re-render, unload leaves zero `.rac-root` nodes and no hidden buttons.
- Live (after approval, by you or me via CDP): five WHOOP charts on a scratch page in svy, theme toggle, unload.

## 10. Decisions (Svy, 2026-11-25)

1. Component name `plot` (was `chart`, which collides with Roam's native chart component); meant for any attribute and many interactive charts.
2. Same-day duplicates: latest edit wins.
3. Daily pages by default; `pages all` built in v1 (§2a).
4. One palette command: Refresh all charts.

## 11. Module contracts

All modules are plain ES modules with no runtime dependencies.

`src/data/syntax.js`
```js
parseChartMacro(blockString, defaults = { range: "30d", kind: "spark" })
// -> { ok: true, spec } | { ok: false, error: string, raw: string }
// spec = { attrs: string[], range: { kind: "days", days: number } | { kind: "all" },
//          kind: "spark"|"line"|"area"|"bar"|"dots", num: number, avg: number|null,
//          pages: "daily"|"all", inPrefix: string|null, stats: boolean,
//          scale: "own"|"shared"|null }   // null = decide from units
findChartMacro(blockString) // -> the first "{{plot: ...}}" substring or null
```

`src/data/values.js`
```js
parseValue(tail, num = 1) // -> { value: number, unit: string } | null
```

`src/data/dates.js`
```js
dailyUidToDate(uid)            // "11-25-2026" -> Date at local midnight, or null
dateKey(date)                  // -> "YYYY-MM-DD" (local)
rangeStart(range, now)         // -> Date at local midnight, or null for "all"
```

`src/data/load.js`
```js
createLoader({ q, pageTitleToDate, now = () => new Date(), ttlMs = 60000 })
// q(query, ...inputs) is roamAlphaAPI.data.q (sync or async; await it)
// -> { loadSeries(spec): Promise<Model>, clear(): void }
// Model = { series: Series[], start: Date|null, end: Date, error: string|null }
// Series = { name, unit, missingPage: boolean,
//            points: [{ t: number /*ms local midnight*/, date: "YYYY-MM-DD", value, raw, uid, pageUid }],  // sorted by t
//            skipped: [{ raw, uid }] }
```

`src/chart/render.js`
```js
renderChart(container, model, spec, { theme, onOpen(uid, { main: boolean }), onRefresh() })
// -> { update(model), destroy() }   // builds SVG + legend + readout inside container
```

`src/chart/theme.js`
```js
resolveTheme(element) // -> { dark: boolean, accent: string[], grid: string, muted: string }
```
