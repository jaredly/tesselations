Our `draw` app has freehand drawing, but it doesn't really allow for "adjustment".
Let's switch to an "svg path" editor.
- double-clicking on the path adds a new point at the path
- click&drag along the path adjusts surrounding control points
- control points are rendered as circles you can click & drag
- cmd-clicking a control point 'deletes' it (sets it to be identical to its adjacent point, and therefore not rendered)
- cmd-clicking a point delets it
