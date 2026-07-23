# Tessellations Studio

Tessellations Studio is a controlled React editor for authoring tile-edge paths
and previewing them as hexagon, square, and rhombus tessellations.

## Install

Install the Studio and its React 18+ peer dependency:

```sh
npm install tessellations-studio react
```

## Usage

Import the component and its stylesheet, then store the current paths in your
application state:

```tsx
import { useState } from "react";
import {
  TessellationsStudio,
  type TessellationsStudioPaths,
  type TileShape,
} from "tessellations-studio";
import "tessellations-studio/styles.css";

const initialPaths: TessellationsStudioPaths = {
  red: "M 0 0 C .2 -.3 .8 -.3 1 0",
};

export function PathEditor() {
  const [paths, setPaths] = useState(initialPaths);
  const [shape, setShape] = useState<TileShape>("rhombus");
  const [angle, setAngle] = useState(60);

  return (
    <TessellationsStudio
      value={paths}
      onChange={setPaths}
      shape={shape}
      onShapeChange={setShape}
      rhombusAngleDegrees={angle}
      onRhombusAngleDegreesChange={setAngle}
    />
  );
}
```

## Props

| Prop | Type | Description |
| --- | --- | --- |
| `value` | `TessellationsStudioPaths` | The controlled red and optional blue paths. |
| `onChange` | `(value: TessellationsStudioPaths) => void` | Called with normalized paths after an edit. |
| `className` | `string` | Optional class added to the Studio root element. |
| `shape` | `TileShape` | Optional controlled preview shape; defaults internally to `"hex"`. |
| `onShapeChange` | `(shape: TileShape) => void` | Called when a shape control is selected. |
| `rhombusAngleDegrees` | `number` | Optional controlled rhombus angle, normalized to `1..179`; defaults internally to `60`. |
| `onRhombusAngleDegreesChange` | `(angle: number) => void` | Called with the normalized angle shown by Studio. |

The package exports `TessellationsStudioPaths`, `TessellationsStudioProps`, and
`TileShape` for TypeScript consumers. It also exports the built-in
`jigsawTessellationPresets` catalog and its `JigsawTessellationPreset` item
type.

Shape and angle are controlled independently. Omitting either value keeps that
field interactive in Studio's internal state. Supplying a value makes the field
controlled; without its matching callback, the control is read-only. Studio
clamps controlled props and user edits to `1..179` degrees, and angle callbacks
receive the exact displayed value.

Tile previews, editor bounds, and an open generated-board preview update when
controlled paths, shape, or angle changes. Automatic board-preview refreshes
retain their seed; the Regenerate command requests a new board.

## Path behavior

The controlled value has this shape:

```ts
interface TessellationsStudioPaths {
  readonly red: string;
  readonly blue?: string;
}
```

Paths are open SVG path data normalized from `(0,0)` to `(1,0)`. `red` is
required. Supplying `blue` authors the blue edge independently; omitting or
clearing it reflects the red path for blue edges and removes `blue` from the
next controlled value.

## Built-in presets

The built-in visual examples are available as readonly public data keyed by
tile shape. Each preset contains a required red path and an optional authored
blue path:

```ts
import {jigsawTessellationPresets} from "tessellations-studio";

const firstHexPreset = jigsawTessellationPresets.hex[0];
```

Shapes without built-in examples are omitted from the catalog.

## License

[MIT](./LICENSE)
