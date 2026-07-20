export const fundamentalPath = `M -0.20248701,-7.888353 C 3.0053696,-8.2234347 6.574241,-10.352643 6.3590275,-14.768381 l 0.9850995,-0.805841 0.7633972,0.369557 0.8506607,5.033963 -3.6308487,3.0741015 0.1230445,2.1539734 C 7.7000922,-6.4771975 9.860729,-7.9637461 12.621706,-7.888353`;

export const p0 = Object.freeze({ x: -0.20248701, y: -7.888353 });
export const p1 = Object.freeze({ x: 12.621706, y: -7.888353 });

export const nativePathLength = Math.hypot(p1.x - p0.x, p1.y - p0.y);

// Conservative control-point bounds; the Bezier curves remain within this box.
export const fundamentalPathBounds = Object.freeze({
  minX: -0.20248701,
  minY: -15.574222,
  maxX: 12.621706,
  maxY: -4.9426271,
});
