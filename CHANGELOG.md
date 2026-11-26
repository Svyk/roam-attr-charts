# Changelog

All notable changes to this project follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-25

### Added

- `{{plot: Attr ...}}` renders any `Attr::` value across daily pages (or `pages all`) as spark, line, area, bar or dots charts, up to four series per block.
- Range, `num N`, `avg N`, `stats`, `scale`, and `in [[Prefix/]]` options; hover crosshair and readout, click to open the source block, legend toggles.
- Lines break at data gaps; stats and labels use each series' display precision.
- Roam theme-aware colors, lazy mounting, cached queries, and a Refresh all charts command.
- Modular source, deterministic build, and Node test suite.
