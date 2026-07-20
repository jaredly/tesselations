Let's make an svg renderer for these boards. I've made a custom svg path in src/svg/path.ts that you can use (it is drawn along a side from {0,0} to {50,0}).
That path describes the 'red' paths. The 'blue' paths should be that path, but flipped vertically (over the x axis) before being transformed.
