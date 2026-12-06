# Rubik's Cube Solver

A Rubik's Cube solver written from scratch for the make.fun bounty
**rubiks-cube-solver-01-run-20261206** ("Build the best Rubik's Cube
solver, 6 December 2026").

## How it works

The solver is a two-phase (Kociemba) search, run on **all three axes**
(U/D, R/L, F/B) with the shortest solution winning:

- `cube.mjs` — the cubie model (corners + edges, orientation and
  permutation), the 18 face turns, and the facelet-string conversion in
  Kociemba order.
- `axis.mjs` — the two-phase coordinate machinery for one axis: twist,
  flip, slice and the two permutation coordinates, with every move table
  and pruning table generated at run time by breadth-first search. The
  coordinates are defined against the axis itself (twist against the
  axis sticker, flip against the axis primary sticker, slice as the
  axis-slice edges), so the same machinery serves all three axes.
- `solver.mjs` — the search. Phase 1 walks to the axis's G1 subgroup
  (shallow first, so most of the length is left for phase 2), phase 2
  finishes with axis quarter turns and side half turns, then a ladder
  tries to beat the best length one move at a time. Every budget counts
  search nodes, never the wall clock, so two runs write the same bytes.
- `main.ts` — the entry point: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` for each of the ten cubes.

## Results (practice set, kit's own scorer)

| | score | mean length |
| --- | --- | --- |
| House baseline (two-phase 1.0.0) | 585,405 | 21.7 |
| This solver | **692,470** | 19.2 |

All ten practice cubes solved, passed, in about 19 seconds of the
60-second wall budget; 50/50 random scrambles (drawn by the kit's own
rule) solved and verified against the kit's cube model.

## Run it

```
node main.ts
```

`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` stand in for `/input` and
`/output` when grading locally. Node 22+, no dependencies, no install.
