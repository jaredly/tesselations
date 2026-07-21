export type TileShape = "hex" | "square" | "rhombus";

export const DEFAULT_RHOMBUS_ANGLE_DEGREES = 60;

export function resolveShape(value: unknown): TileShape {
  if (value === undefined || value === "hex") {
    return "hex";
  }
  if (value === "square") {
    return "square";
  }
  if (value === "rhombus") {
    return "rhombus";
  }
  throw new TypeError('Shape must be "hex", "square", or "rhombus"');
}

export function resolveRhombusAngleDegrees(value: unknown): number {
  if (value === undefined) {
    return DEFAULT_RHOMBUS_ANGLE_DEGREES;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value >= 180) {
    throw new RangeError("Rhombus angle must be a finite number strictly between 0 and 180 degrees");
  }
  return value;
}
