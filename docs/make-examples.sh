
# pnpm tessellations generate --width 12 --height 8 --seed example --svg ok.svg

node ../dist/src/cli/tessera.js generate --shape hex --width 5 --height 4 --seed readme-hex --path hex.path --svg images/tessellations-hex.svg
node ../dist/src/cli/tessera.js generate --shape square --width 5 --height 8 --seed readme-squ --path square.path --svg images/tessellations-square.svg
node ../dist/src/cli/tessera.js generate --shape rhombus --rhombus-angle 72.5 --width 5 --height 8 --seed readme-rhombus --path rhombus-red.path --blue-path rhombus-blue.path --svg images/tessellations-rhombus.svg
