import assert from "node:assert/strict";
import test from "node:test";

import { boardTopology } from "../src/model/board-topology.js";
import { DIRECTIONS, cellIndex, coordinates, opposite } from "../src/model/hex-grid.js";
import { rhombusRowCorrection } from "../src/model/rhombus-grid.js";
import { SQUARE_DIRECTIONS, squareOpposite } from "../src/model/square-grid.js";

test("hex row-major cells map to odd-column-down axial coordinates", () => {
  assert.deepEqual(coordinates(4, 0), [0, 0]);
  assert.deepEqual(coordinates(4, 1), [1, 0]);
  assert.deepEqual(coordinates(4, 2), [2, -1]);
  assert.deepEqual(coordinates(4, 5), [1, 1]);
  assert.equal(cellIndex(4, 2, -1), 2);
  assert.equal(cellIndex(4, 1, 1), 5);
});

test("all board topologies round trip their finite cells", () => {
  for (const topology of [
    boardTopology("hex"),
    boardTopology("square"),
    boardTopology("rhombus", 35),
    boardTopology("rhombus", 90),
    boardTopology("rhombus", 140),
  ]) {
    for (let index = 0; index < 35; index += 1) {
      const [q, r] = topology.coordinates(5, index);
      assert.equal(topology.cellIndex(5, 7, q, r), index);
    }
  }
});

test("hex offset neighbors are reciprocal at both column parities", () => {
  const topology = boardTopology("hex");
  for (const center of [12, 13]) {
    for (const direction of DIRECTIONS) {
      const neighbor = topology.neighborIndex(5, 5, center, direction);
      assert.notEqual(neighbor, null);
      assert.equal(
        topology.neighborIndex(5, 5, neighbor as number, opposite(direction)),
        center,
      );
    }
  }
  assert.equal(topology.neighborIndex(3, 3, 0, 3), null);
  assert.equal(topology.neighborIndex(3, 3, 0, 4), null);
  assert.equal(topology.neighborIndex(3, 3, 0, 5), null);
  assert.equal(topology.neighborIndex(3, 3, 1, 2), 3);
  assert.equal(topology.neighborIndex(3, 3, 1, 0), 5);
});

test("rhombus correction bounds horizontal shear and follows Math.round ties", () => {
  assert.equal(rhombusRowCorrection(0, 60), 0);
  assert.equal(rhombusRowCorrection(1, 60), 1);
  assert.equal(rhombusRowCorrection(2, 60), 1);
  assert.equal(rhombusRowCorrection(1, 90), 0);
  assert.equal(Object.is(rhombusRowCorrection(1, 120), -0), false);

  for (const angle of [15, 35, 60, 90, 120, 145, 165]) {
    const cosine = Math.cos(angle * Math.PI / 180);
    for (let row = 0; row < 20; row += 1) {
      const residual = row * cosine - rhombusRowCorrection(row, angle);
      assert.ok(residual >= -0.5 - 1e-12 && residual <= 0.5 + 1e-12);
    }
  }
});

test("square and rhombus neighbors are reciprocal in four directions", () => {
  for (const topology of [
    boardTopology("square"),
    boardTopology("rhombus", 35),
    boardTopology("rhombus", 90),
    boardTopology("rhombus", 145),
  ]) {
    for (let index = 0; index < 25; index += 1) {
      for (const direction of SQUARE_DIRECTIONS) {
        const neighbor = topology.neighborIndex(5, 5, index, direction);
        if (neighbor !== null) {
          assert.equal(
            topology.neighborIndex(5, 5, neighbor, squareOpposite(direction)),
            index,
          );
        }
      }
    }
  }
});

test("resolved rhombus topologies are angle-local and square remains row-major", () => {
  const acute = boardTopology("rhombus", 35);
  const obtuse = boardTopology("rhombus", 145);
  assert.notDeepEqual(acute.coordinates(4, 12), obtuse.coordinates(4, 12));
  assert.deepEqual(acute.coordinates(4, 12), acute.coordinates(4, 12));

  const square = boardTopology("square");
  assert.deepEqual(square.coordinates(4, 6), [2, 1]);
  assert.equal(square.cellIndex(4, 3, 2, 1), 6);
});
