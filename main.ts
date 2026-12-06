// Entry point: Node 22 runs `node /bot/main.ts` on one set of ten cubes.
// Reads /input/<id>/cube.txt, writes /output/<id>/solution.txt for each.
// (MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR stand in for the mounts when the
// kit grades locally.) The work is bounded by search-node budgets, never by
// the wall clock, so two executions write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets } from './cube.mjs';
import { solveCube, solveMovesText, DEFAULT_OPTS } from './solver.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

for (const id of readdirSync(I).sort()) {
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  let moves = solveCube(cube);
  if (moves === null) {
    // Last resort: much larger budgets, no ladder. A cube left unanswered
    // would sink the whole set's pass, so answer it somehow.
    moves = solveCube(cube, {
      ...DEFAULT_OPTS,
      firstNodeLimit: 20000000,
      fallbackNodeLimit: 50000000,
      rungNodeLimit: 0,
    });
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves === null ? '' : solveMovesText(moves)) + '\n');
}
