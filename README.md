# Attribute Charts

Charts `Name::` attribute values across daily pages inside a Roam block. Read-only: it never writes to the graph.

```
{{plot: HRV}}
{{plot: Sleep 90d num 2 line}}
{{plot: HRV, RHR 90d line}}
{{plot: [[Day strain]] 12w bar avg 7 stats}}
```

Range is `Nd`, `Nw`, `Nm`, `Ny` or `all`. Kinds are `spark` (default), `line`, `area`, `bar`, `dots`. Other options: `num N`, `avg N`, `pages all`, `in [[Prefix]]`, `stats`, `scale own|shared`. Hover a chart for a readout, click a point to open its source block in the sidebar (Shift-click for the main window), click empty space to refresh. The full syntax is in `docs/spec-v1.md`.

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
