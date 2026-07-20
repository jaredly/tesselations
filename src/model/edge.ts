export type EdgeColor = "red" | "blue";
export type BoundarySign = -1 | 1;

export interface EdgeLabel {
  readonly color: EdgeColor;
  readonly sign: BoundarySign;
}

export function edgesMatch(a: EdgeLabel, b: EdgeLabel): boolean {
  return a.color === b.color && a.sign === -b.sign;
}
