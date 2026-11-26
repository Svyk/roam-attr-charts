# Attribute Charts

Charts `Name::` attribute values across daily pages inside a Roam block. Build a chart with a form, or type the macro.

```
{{plot}}
{{plot: HRV}}
{{plot: Sleep 90d num 2 line}}
{{plot: HRV, RHR 90d line}}
{{plot: [[Day strain]] 12w bar avg 7 stats}}
```

Range is `Nd`, `Nw`, `Nm`, `Ny` or `all`. Kinds are `spark` (default), `line`, `area`, `bar`, `dots`. Other options: `num N`, `avg N`, `pages all`, `in [[Prefix]]`, `stats`, `scale own|shared`. The full syntax is in `docs/spec-v1.md`; the 0.2 additions are in `docs/spec-v2.md`.

## Builder

An empty macro (`{{plot}}`, `{{plot:}}` or `{{[[plot]]}}`) opens the builder. Pick up to four attributes (the list shows how many numeric values each has), a range, a type and the options. The preview is the real chart. Done rewrites the macro in the same block; Cancel leaves the block alone. A macro with a syntax error shows its message and an **Edit chart** button that opens the builder.

Attribute names are case sensitive: `weight` and `Weight` are different attributes and chart separately.

Right-click a block bullet and choose **Plugins → Attribute Charts: Insert chart**. An empty block becomes `{{plot}}`; any other block gets a new `{{plot}}` block below it.

## Toolbar

Hover a chart to show three buttons at the top right: **Edit chart** (opens the builder with the chart's settings), **Edit text** (puts the cursor in the block's raw text) and **Refresh**. A spark has an Edit chart button after its value. Clicking a chart no longer opens a sidebar or edit mode.

## Comments

Click inside a chart to pin a popover for that date. It lists each visible series with its value and an **Open** button (sidebar; Shift-click for the main window). Type in the box and press Enter to add a native Roam comment on that point's block. With two or more series, click a series name to choose which block the comment goes on. Points that have comments get a ring; the hover readout shows the newest comment.

## What it writes

It reads only. It writes in three cases, each started by you:

- Done in the builder rewrites the `{{plot}}` macro inside its own block. The rest of the block text is untouched.
- Sending a comment in the popover adds a comment through Roam's own comment API.
- **Insert chart** in the block menu fills an empty block or creates a new `{{plot}}` block.

Settings: default range and default kind. One palette command: **Attribute Charts: Refresh all charts**.

## Install as a Developer Extension

First run `npm ci --ignore-scripts --no-audit --no-fund`, then `npm run build`. In the target Roam graph, open **Settings → Roam Depot**, enable **Developer mode**, then use **Developer Extensions → Load extension**.

For a local build:

1. Choose **Local folder**.
2. Select this repository root—the folder containing `README.md`, `extension.js`, and optional `extension.css`.
3. Local-folder extensions do not auto-start after a new app session because the browser requires a fresh filesystem permission. Load the folder again from Developer Extensions, or use `Ctrl-D`, then `Ctrl-R`.

For a hosted build:

1. Enable GitHub Pages with **GitHub Actions** as the repository's Pages source.
2. Choose **URL** in Roam and enter the public root URL exactly as `https://OWNER.github.io/REPOSITORY`—include `https://`, and do not append `/extension.js`.
3. Confirm that `https://OWNER.github.io/REPOSITORY/README.md` and `/extension.js` open publicly. URL extensions auto-start and are downloaded again when Roam opens or the developer extensions reload.

Developer extensions are installed **per client, not synced through the graph**. Repeat the URL installation on every desktop/browser profile or mobile client that should run it. Reload all developer extensions with `Ctrl-D`, then `Ctrl-R`, or use **Settings → Roam Depot → Developer Extensions → Reload**.

## GitHub Pages and Depot

On a push to `main`, CI builds, scans, and tests first. Both workflows then require `git diff --exit-code` for generated artifacts. Pages upload and deployment cannot run when validation or drift detection fails. The published `deploy/extension.js` and `extension.css` are byte-for-byte identical to the root artifacts used for a Depot submission.

For personal testing, add the repository's Pages URL in Roam Depot developer mode as described above. A future Depot submission should use the same reviewed source and root artifacts, with the repository pinned according to Roam Depot's current submission requirements.

## Release checklist

- Update `package.json` and `CHANGELOG.md`.
- Run `npm run check`.
- Inspect the generated diff and scan it for secrets.
- Commit source and generated artifacts together.
- Tag the release after `main` is green.
- Reload the developer extension in a disposable test graph before publishing.

## License

[MIT](LICENSE)
