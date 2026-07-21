# Changelog

## Unreleased

## 0.2.0

- Replaced the 20-cell per-axis solver cap with a configurable 2,000-cell default resource budget.
- Added support for long narrow boards and `--max-cells` CLI configuration.
- Prepared the corrected `tessellations` package name for publication.

## 0.1.0

- Initial release of the Tessellations TypeScript library and command-line tool.
- Generate, validate, and enumerate compatible hexagon, square, and rhombus boards.
- Solve boards and extract individual piece geometry through the public API.
- Render SVG boards with built-in or custom red and blue edge paths.
