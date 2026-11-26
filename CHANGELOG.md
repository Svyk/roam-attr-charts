# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.1] - 2026-11-26

### Fixed

- A point standing alone between two data gaps is now drawn on line, area and spark charts with more than 60 points.

## [0.2.0] - 2026-11-26

### Added

- Chart builder: an empty `{{plot}}` opens a form with attribute search, range, type and option controls and a live preview. Done rewrites the macro in its block.
- Edit chart button on a macro with a syntax error.
- Hover toolbar on every chart: Edit chart, Edit text, Refresh. A spark gets an Edit chart button.
- Point popover with the date, each series' value, Open, and a comment box that adds a native Roam comment. Commented points show a ring; the hover readout shows the newest comment.
- Block menu entry **Attribute Charts: Insert chart**.
- `{{plot:}}`, `{{plot: }}` and `{{[[plot]]}}` count as empty macros.

### Changed

- Clicking a chart no longer opens the sidebar or edits the block; click events stop at the chart. Open a point from the popover.
- The extension now writes to the graph in three user-triggered cases (builder Done, comment, Insert chart).

## [0.1.0] - 2026-11-25

### Added

- `{{plot: Attr ...}}` renders any `Attr::` value across daily pages (or `pages all`) as spark, line, area, bar or dots charts, up to four series per block.
- Range, `num N`, `avg N`, `stats`, `scale`, and `in [[Prefix/]]` options; hover crosshair and readout, click to open the source block, legend toggles.
- Lines break at data gaps; stats and labels use each series' display precision.
- Roam theme-aware colors, lazy mounting, cached queries, and a Refresh all charts command.
- Modular source, deterministic build, and Node test suite.
