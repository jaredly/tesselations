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
} from "tessellations-studio";
import "tessellations-studio/styles.css";

const initialPaths: TessellationsStudioPaths = {
  red: "M 0 0 C .2 -.3 .8 -.3 1 0",
};

export function PathEditor() {
  const [paths, setPaths] = useState(initialPaths);

  return <TessellationsStudio value={paths} onChange={setPaths} />;
}
```

## Props

| Prop | Type | Description |
| --- | --- | --- |
| `value` | `TessellationsStudioPaths` | The controlled red and optional blue paths. |
| `onChange` | `(value: TessellationsStudioPaths) => void` | Called with normalized paths after an edit. |
| `className` | `string` | Optional class added to the Studio root element. |

The package exports both `TessellationsStudioPaths` and
`TessellationsStudioProps` for TypeScript consumers.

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

## License

[MIT](./LICENSE)
