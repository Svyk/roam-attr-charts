# Attribute Charts v0.2 spec

Adds three things to v0.1 (`docs/spec-v1.md` still holds for everything not named here): a chart builder, comments on data points, and a hover toolbar. Version 0.2.0.

## 1. What changed in the rules

- v0.1 never wrote to the graph. v0.2 writes in exactly three user-triggered cases: the builder's Done button rewrites the `{{plot}}` macro inside its own block, the point popover adds a native Roam comment, and the block context menu item inserts a `{{plot}}` block. Never `:harc/*`, `:entity/attrs`, `:attr/proxy`, `BT_attr*`.
- Still one palette command, no slash commands, no document or window key listeners. Key listeners exist only on the builder and popover containers while they are on screen.
- Clicking a chart no longer opens the sidebar and no longer puts the block into edit mode. `.rac-root` stops `mousedown`, `mouseup`, `pointerdown`, `pointerup`, `click`, `dblclick` from reaching Roam (stopPropagation only, never preventDefault). Raw text is reached from the toolbar.

## 2. Syntax (src/data/syntax.js)

- `{{plot}}`, `{{plot:}}`, `{{plot: }}`, `{{[[plot]]}}` are the **empty macro**. Roam renders all four as `button.rm-xparser-default-plot` (verified live 2026-11-26). `parseChartMacro` returns `{ ok: true, empty: true, spec }` where `spec` is the default spec with `attrs: []`.
- Macro start regex, shared by syntax.js and mount.js: `/\{\{\s*(?:\[\[plot\]\]|plot)\s*(?::|\}\})/gi`.
- `findMacros(blockString) -> [{ start, end, body }]` in document order. `end` is the index just past the closing `}}`; `body` is the text between `:` and `}}` trimmed (`""` for the empty forms).
- `serializeSpec(spec) -> string`, the macro body. Order: attrs joined with `, `; range; kind; then only when set: `num N` (N > 1), `avg N`, `pages all` (pages all and no prefix), `in [[Prefix]]`, `stats`, `scale own|shared`. Range and kind are always written. A name is written bare when `parseChartMacro` reads it back identically, else as `[[Name]]`. Round trip: `parseChartMacro("{{plot: " + serializeSpec(s) + "}}").spec` deep-equals `s` for every valid spec.
- `replaceMacro(blockString, index, body) -> string` replaces the index-th plot macro with `{{plot: body}}` and leaves every other character untouched. Returns `null` when there is no such macro.
- Range presets for the builder: `7d 30d 90d 6m 1y all`.

## 3. Attribute list (src/data/attrs.js)

`createAttrIndex({ q, ttlMs = 60000, now = Date.now }) -> { list(): Promise<[{ name, count }]>, clear() }`

One query, measured 570–620 ms on svy for 174 names, so it runs only when a builder opens and is cached:

```clojure
[:find ?title (count ?b)
 :where [?b :block/refs ?a] [?a :node/title ?title] [?b :block/string ?s]
        [(str ?title "::") ?pre] [(clojure.string/starts-with? ?s ?pre)]
        [(re-pattern "::\\s*-?\\d") ?re] [(re-find ?re ?s)]]
```

Sorted by count descending, then name. In-flight calls share one promise. A failed query is not cached and rejects.

## 4. Comments (src/data/comments.js)

Roam stores a comment on the commented block's own page (verified live 2026-11-26):

```
[[roam/comments]]
  [[November 26th, 2026]]
    [[Svy]]
      ((target-uid))        <- thread block, string is exactly ((uid))
        reply text          <- one child per reply
```

`createComments({ q, addComment, ttlMs = 60000, now = Date.now }) -> { load(uids), add(uid, text), invalidate(uid), clear() }`

- `load(uids) -> Promise<Map<uid, [{ uid, text, time }]>>`, replies oldest first, only uids that have replies. One query per 400 uids:

```clojure
[:find ?tuid ?ruid ?rs ?rt
 :in $ [?tuid ...]
 :where [?t :block/uid ?tuid] [?c :block/refs ?t]
        [?c :block/parents ?rc] [?rc :block/string "[[roam/comments]]"]
        [?c :block/children ?r] [?r :block/uid ?ruid] [?r :block/string ?rs]
        [(get-else $ ?r :create/time 0) ?rt]]
```

- `add(uid, text)` trims, rejects an empty string, calls `addComment({ "block-uid": uid, "reply-string": text })` (`roamAlphaAPI.data.block.addComment`), invalidates that uid, resolves with the API result.

## 5. Chart changes (src/chart/render.js, src/chart/popover.js)

`renderChart(container, model, spec, { theme, onOpen, onEdit, onEditText, onRefresh, onComment, comments })` returns `{ update(model), setComments(map), destroy() }`. Every callback is optional; a missing callback hides its control.

- **Toolbar** `.rac-tools`, top right of every non-spark chart, shown by CSS on `.rac-root:hover` and `:focus-within`: three `<button type="button">` with `title` and `aria-label`: `Edit chart` (`onEdit`), `Edit text` (`onEditText`), `Refresh` (`onRefresh`). Icons are inline SVG. A spark gets one small `Edit chart` button after its value.
- **Comment marks**: a point whose uid has replies in `comments` gets `circle.rac-note` (r 5, no fill, stroke in the series color) on line, area and dots; on bars a `circle.rac-note` r 3 centred 6 px above the bar. No mark on a spark.
- **Hover readout**: unchanged first line. When a hovered row has replies, a second line `.rac-readout-note` shows the newest reply, cut at 80 characters.
- **Click inside the plot** pins the point popover for the snapped date (v0.1 opened the sidebar). Clicking another date moves it. Legend toggle is unchanged. The readout no longer handles clicks.
- **Popover** `.rac-pop` (src/chart/popover.js), positioned inside `.rac-root` near the crosshair, kept within the chart width:
  - header: long date, close button `×`;
  - one row per visible series with a point on that date: swatch, name, value with unit, `Open` button (`onOpen(uid, { main: shiftKey })`); under the row its replies as plain text (`textContent`), at most three, then `+N more`;
  - when `onComment` is given: one `<input type="text">` with placeholder `Comment on <series name>…` and a `Comment` button. With two or more rows, clicking a row's name selects it as the comment target (`.rac-pop-target`); the first row is the default;
  - Enter or the button calls `onComment(uid, text)`. While pending the input is disabled. On resolve the input clears and the reply appears at once (the caller follows with `setComments`). On reject the popover shows `.rac-pop-error` with the message and keeps the text;
  - Escape closes. A click on the chart outside the popover moves or closes it. While open, one `pointerdown` listener on the document (capture) closes it for clicks outside `.rac-root`; it is removed on close and on destroy;
  - the popover stops `keydown`, `keyup`, `keypress`, `beforeinput`, `input`, `paste`, `copy`, `cut` from propagating.
- `setComments(map)` redraws marks and refreshes an open popover without closing it or losing typed text.
- `update(model)` closes the popover only when its date is no longer in the model.

## 6. Builder (src/ui/builder.js)

`renderBuilder(container, { spec, theme, listAttrs, loadPreview, renderPreview, serialize, onDone, onCancel }) -> { destroy() }`

Rows, label left and control right, native elements only, nothing set through innerHTML:

| Row | Control |
|---|---|
| Plot | chips for chosen attributes (`×` removes), then a text input. Typing filters `listAttrs()` by case-insensitive substring; the list shows up to 8 names with their counts. Up/Down move the highlight, Enter adds the highlighted name or the typed text, Backspace in an empty input removes the last chip, Escape closes the list. Maximum 4; the input hides at 4. |
| Range | segmented buttons `7d 30d 90d 6m 1y All`. A range that is not a preset shows as one extra selected button with its own text (`45d`). |
| Type | segmented buttons `Spark Line Area Bar Dots`. |
| Options | `Average` select (Off, 7, 14, 30; a different current value is added to the list), `Stats` checkbox, `Number` select (1st, 2nd, 3rd), `Pages` select (Daily pages, All pages), `Scale` select (Auto, Shared, Own) shown only with 2+ attributes. |
| Preview | the real chart for the current spec: `loadPreview(spec)` 150 ms after the last change, then `renderPreview(el, model, spec)`. Stale results are dropped. With no attribute: `Pick an attribute to plot`. |
| Footer | the macro as text `{{plot: …}}` from `serialize(spec)`, then `Done` (disabled without an attribute) and `Cancel`. |

- `spec.inPrefix` is not editable here and is carried through unchanged.
- `onDone(spec)` may return a promise; while pending both buttons are disabled; a rejection shows `.rac-b-error` with the message.
- The builder root stops the same key and pointer events as the popover. No listener outside the root.
- `destroy()` removes every node, listener and timer.

## 7. Mounting (src/mount.js)

- Host element class: `rac-host dont-focus-block`.
- Empty macro: the host shows the builder with the default spec. Parse error: the error text plus an `Edit chart` button that opens the builder with the default spec.
- `onEdit`: the chart is replaced by the builder holding the chart's spec. Cancel redraws the chart.
- Done: pull the block string again, `replaceMacro(string, index, serialize(spec))`, and when it differs call `roamAlphaAPI.updateBlock({ block: { uid, string } })`. Roam re-renders the block and the new button mounts normally. `null` from `replaceMacro` rejects with `the block changed; reopen the builder`.
- `onEditText`: `roamAlphaAPI.ui.setBlockFocusAndSelection({ location: { "block-uid": uid, "window-id": windowId } })`, where `windowId` is the block element id `block-input-<windowId>-<uid>` without its prefix and uid.
- `onRefresh`: clear the loader and comment caches, reload that chart.
- After a chart loads, non-spark charts call `comments.load(all point uids)` and `chart.setComments(map)`. A failure is logged and leaves the chart without marks.
- `onComment(uid, text)`: `comments.add`, then load again and `setComments`.
- Block context menu, one entry, label `Attribute Charts: Insert chart`: an empty block becomes `{{plot}}`; otherwise a new block `{{plot}}` is created directly below the clicked block. Removed on unload.
- Unload leaves no host, builder, popover, listener or context menu entry.

## 8. Tests

Unit tests in plain node with the fake DOM: syntax round trip and `replaceMacro`, attrs, comments, builder, popover, marks, toolbar, mount flows (empty macro to builder to `updateBlock`; edit and cancel; comment add; context menu). Headless Chrome check with a fake `roamAlphaAPI`: builder in light and dark, typing in the attribute input, Done rewriting the block, a pinned popover, typing a comment, a marked point, and a clean unload.
