Can you audit the public api of tesselations and figure out what should actually be public? Currently we've got a barrel file that just re-exports everything. We should be pretty minimal in what we expose.
- a way to 'solve' a board
- a way to turn a solved board into a set of pieces, each with svg path edges and other metadata

The 'set of pieces' response will be used to make an ../umkehr/packages/jigsaw JigsawBoard, so we'll want to be able to create PathSegments with edgeIds from whatever tesselations returns.
