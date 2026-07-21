# Upstream prerequisites for tessellated jigsaw integration

The Umkehr jigsaw creator is integrating `tesselations` and `tesselations-studio`. Two upstream
changes are required before the host implementation can be completed cleanly.

## 1. Controlled Studio shape and rhombus angle

Extend `TesselationsStudioProps` with backwards-compatible controlled values and callbacks for the
preview tile shape and rhombus internal angle.

Suggested API:

```ts
interface TesselationsStudioProps {
    readonly value: TesselationsStudioPaths;
    readonly onChange: (value: TesselationsStudioPaths) => void;
    readonly className?: string;
    readonly shape?: TileShape;
    readonly onShapeChange?: (shape: TileShape) => void;
    readonly rhombusAngleDegrees?: number;
    readonly onRhombusAngleDegreesChange?: (angle: number) => void;
}
```

Requirements:

- Existing consumers that omit the new props retain current internal defaults and behavior.
- When a controlled value is supplied, Studio renders that value and does not drift back to its
  internal default after path edits or rerenders.
- Shape controls call `onShapeChange`; rhombus angle controls call
  `onRhombusAngleDegreesChange` with the same normalized values Studio displays.
- External controlled-value changes update tile previews, editor bounds, and generated-board
  preview immediately without resetting red/blue path edits or unrelated undo history.
- Rhombus angle remains strictly between 0 and 180 degrees and has clear validation behavior.
- Export any `TileShape` type needed by consumers from the package root.
- Add component tests for controlled and uncontrolled operation, prop changes after mount, and a
  controlled 60-degree rhombus.
- Update the README props table and usage example.

## 2. Raise the solver dimension limit

`solveBoard` currently rejects a width or height over 20. The jigsaw host derives a finite source
lattice large enough to cover a rotated image rectangle around an arbitrary lattice origin, so
normal boards can require more than 20 cells on one axis.

Requirements:

- Remove or substantially raise the hard-coded 20-cell per-axis cap.
- Retain validation for positive integer dimensions.
- Prefer an explicit maximum total-cell/resource budget over a small per-axis limit so long, narrow
  boards remain possible without allowing obviously impractical allocations.
- Return/throw a clear error that reports the supported limit when the resource budget is exceeded.
- Keep deterministic results for the same shape, dimensions, options, seed, and package version.
- Add solver tests immediately above the old limit for hex, square, and rhombus boards, including a
  long narrow case.
- Add a resource-limit test that fails before allocating an impractical board.
- Document the new supported limits and any performance implications.

## Delivery

- Publish compatible new versions of both packages from the same repository.
- Include updated declaration files and README documentation in the packages.
- Provide the released version numbers so Umkehr can update its package manifest and lockfile.
