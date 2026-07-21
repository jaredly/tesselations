Tesselations is a tiling game where there are 8 different kinds of hexagonal tiles.

Each side of a tile has a direction (arrow pointing from one point to the other, or the reverse)
and color (red or blue)

In order for two hexagon tiles to 'pair', the touching sides must match color and arrow direction.

Each hexagon tile, with points A,B,C,D,E,F
has the following colors:

AB BC CD = red
AF FE ED = blue

AB/AF have paired directions; if AB has direction A->B, then AF has direction A->F.
same with BC/FE, and CD/ED

There are eight possible such tiles (corresponding to the eight 3-bit binary numbers), corresponding to the directions of the first, second, and third side pairs

Here's the question: is it possible to construct an algorithm that produces valid tilings of the plane?
Greedy random search is unlikely to do it. Does this fit into any well-studied problem types?
