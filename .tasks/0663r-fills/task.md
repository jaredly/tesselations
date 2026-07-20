For the svg renderer, let's render the 'filled tiles' as well as the outlines. We'll color the tiles based on their edge configurations (8 possible tile types), independent of rotation.
I've added src/svg/colors.ts with a color palette for you to use (it has 10, just use the first 8 colors).
