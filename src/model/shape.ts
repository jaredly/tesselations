export type TileShape = "hex" | "square";

export function resolveShape(value: unknown): TileShape {
  if (value === undefined || value === "hex") {
    return "hex";
  }
  if (value === "square") {
    return "square";
  }
  throw new TypeError('Shape must be "hex" or "square"');
}
