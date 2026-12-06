// The search: two-phase with a ladder, run on each of the three UD axes.
//
// For one axis, the search first finds a solution (the phase-1 depth walk
// meets G1 states shallow, with most of the total length left for phase 2,
// so they usually work), then ladders down: it tries to beat the best
// length by one move at a time, each rung a bounded exact-length search.
// The shortest solution over the three axes wins. Every budget counts
// search nodes, never the wall clock, so two runs write the same bytes.

import { moveName } from './cube.mjs';
import { AXES } from './axis.mjs';

const BudgetExhausted = Symbol('budget');

class Budget {
  constructor(limit) { this.n = 0; this.limit = limit; }
  tick() { if (++this.n > this.limit) throw BudgetExhausted; }
}

// ---- phase 2: finish a G1 cube with axis quarter turns and side halves --
function dfs2(ctx, cp, ep, sp, depthLeft, lastFace, path, budget) {
  budget.tick();
  if (cp === 0 && ep === 0 && sp === 0) return true;
  if (depthLeft === 0) return false;
  if (ctx.PRUN_SC[sp * 40320 + cp] > depthLeft) return false;
  if (ctx.PRUN_SE[sp * 40320 + ep] > depthLeft) return false;
  const P2 = ctx.P2_MOVES;
  for (let k = 0; k < 10; k++) {
    const m = P2[k];
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (face === lastFace - 3) continue; // the opposite face, lower order: same tree twice
    path.push(m);
    if (dfs2(ctx, ctx.CPERM_MOVE[cp * 10 + k], ctx.EPERM_MOVE[ep * 10 + k], ctx.SPERM_MOVE[sp * 10 + k],
      depthLeft - 1, face, path, budget)) return true;
    path.pop();
  }
  return false;
}

/** Run phase 2 on the cube the phase-1 path leads to. Returns the phase-2
 *  moves, or null. `lastFace` is the face of the path's last move. */
function tryPhase2(ctx, cube, path, depthLeft, budget) {
  const g = cube.clone().apply(path);
  const cp = ctx.cornerPermOf(g), ep = ctx.udEdgePermOf(g), sp = ctx.slicePermOf(g);
  const lastFace = path.length === 0 ? -1 : (path[path.length - 1] / 3) | 0;
  const p2 = [];
  if (dfs2(ctx, cp, ep, sp, depthLeft, lastFace, p2, budget)) return p2;
  return null;
}

// ---- phase 1: reach G1 --------------------------------------------------
// dfs1Exact walks (twist, flip, slice) to exactly `depthLeft` more moves.
// When it lands in G1 it tries phase 2 for the rest of the total length.
function dfs1Exact(ctx, tw, fl, sl, depthLeft, lastFace, path, totalLeft, cube, budget) {
  budget.tick();
  if (depthLeft === 0) {
    if (tw === 0 && fl === 0 && sl === 0) {
      const p2 = tryPhase2(ctx, cube, path, totalLeft, budget);
      if (p2 !== null) return path.concat(p2);
    }
    return null;
  }
  if (ctx.PRUN_ST[sl * 2187 + tw] > depthLeft) return null;
  if (ctx.PRUN_SF[sl * 2048 + fl] > depthLeft) return null;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (face === lastFace - 3) continue;
    path.push(m);
    const r = dfs1Exact(ctx, ctx.TWIST_MOVE[tw * 18 + m], ctx.FLIP_MOVE[fl * 18 + m], ctx.SLICE_MOVE[sl * 18 + m],
      depthLeft - 1, face, path, totalLeft, cube, budget);
    if (r !== null) return r;
    path.pop();
  }
  return null;
}

// dfs1Free: the free dive. At every node already in G1 it tries phase 2
// with whatever of the total length is left, then keeps walking deeper
// (up to maxDepth1) when that fails.
function dfs1Free(ctx, tw, fl, sl, used, maxDepth1, maxLen, lastFace, path, cube, budget) {
  budget.tick();
  if (tw === 0 && fl === 0 && sl === 0) {
    const p2 = tryPhase2(ctx, cube, path, maxLen - used, budget);
    if (p2 !== null) return path.concat(p2);
  }
  if (used === maxDepth1) return null;
  const depthLeft = maxDepth1 - used;
  if (ctx.PRUN_ST[sl * 2187 + tw] > depthLeft) return null;
  if (ctx.PRUN_SF[sl * 2048 + fl] > depthLeft) return null;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (face === lastFace - 3) continue;
    path.push(m);
    const r = dfs1Free(ctx, ctx.TWIST_MOVE[tw * 18 + m], ctx.FLIP_MOVE[fl * 18 + m], ctx.SLICE_MOVE[sl * 18 + m],
      used + 1, maxDepth1, maxLen, face, path, cube, budget);
    if (r !== null) return r;
    path.pop();
  }
  return null;
}

/** A solution of total length exactly `total` (or null: none found inside
 *  the node budget). Walks phase-1 depths from 0 up. */
function searchLength(ctx, cube, total, nodeLimit) {
  const budget = new Budget(nodeLimit);
  const tw = ctx.twistOf(cube), fl = ctx.flipOf(cube), sl = ctx.sliceOf(cube);
  try {
    for (let d1 = 0; d1 <= total; d1++) {
      const r = dfs1Exact(ctx, tw, fl, sl, d1, -1, [], total - d1, cube, budget);
      if (r !== null) return r;
    }
  } catch (e) {
    if (e !== BudgetExhausted) throw e;
  }
  return null;
}

/** Probe: for each phase-1 depth, does a solution of length `total` exist?
 *  Returns the first successful depth and the nodes spent per depth (for
 *  tuning maxDepth1). */
export function probeDepths(ctx, cube, total, nodeLimit) {
  const out = [];
  for (let d1 = 0; d1 <= total; d1++) {
    const budget = new Budget(nodeLimit);
    const tw = ctx.twistOf(cube), fl = ctx.flipOf(cube), sl = ctx.sliceOf(cube);
    try {
      const r = dfs1Exact(ctx, tw, fl, sl, d1, -1, [], total - d1, cube, budget);
      out.push({ d1, nodes: budget.n, found: r !== null });
      if (r !== null) return { depths: out, first: d1 };
    } catch (e) {
      if (e !== BudgetExhausted) throw e;
      out.push({ d1, nodes: budget.n, found: false, exhausted: true });
    }
  }
  return { depths: out, first: -1 };
}

/** searchLength with its node use reported (for tuning the budgets). */
export function searchLengthCounted(ctx, cube, total, nodeLimit) {  const budget = new Budget(nodeLimit);
  const tw = ctx.twistOf(cube), fl = ctx.flipOf(cube), sl = ctx.sliceOf(cube);
  try {
    for (let d1 = 0; d1 <= total; d1++) {
      const r = dfs1Exact(ctx, tw, fl, sl, d1, -1, [], total - d1, cube, budget);
      if (r !== null) return { moves: r, nodes: budget.n, exhausted: false };
    }
  } catch (e) {
    if (e !== BudgetExhausted) throw e;
    return { moves: null, nodes: budget.n, exhausted: true };
  }
  return { moves: null, nodes: budget.n, exhausted: false };
}

/** The first solution of length at most maxLen the search meets, or null.
 *  Walks phase-1 depths from 0 up: the first G1 states met sit shallow,
 *  with most of the total length left for phase 2, so they usually work. */
function findFirst(ctx, cube, maxLen, maxDepth1, nodeLimit) {
  const budget = new Budget(nodeLimit);
  const tw = ctx.twistOf(cube), fl = ctx.flipOf(cube), sl = ctx.sliceOf(cube);
  try {
    for (let d1 = 0; d1 <= maxDepth1; d1++) {
      const r = dfs1Exact(ctx, tw, fl, sl, d1, -1, [], maxLen - d1, cube, budget);
      if (r !== null) return r;
    }
  } catch (e) {
    if (e !== BudgetExhausted) throw e;
  }
  return null;
}

function findFirstFree(ctx, cube, maxLen, maxDepth1, nodeLimit) {
  const budget = new Budget(nodeLimit);
  const tw = ctx.twistOf(cube), fl = ctx.flipOf(cube), sl = ctx.sliceOf(cube);
  try {
    return dfs1Free(ctx, tw, fl, sl, 0, maxDepth1, maxLen, -1, [], cube, budget);
  } catch (e) {
    if (e !== BudgetExhausted) throw e;
    return null;
  }
}

/**
 * The ladder: beat the current length one move at a time, but only below
 * `ceiling` — a length another axis already reached is not worth chasing.
 */
function improveBelow(ctx, cube, cur, ceiling, nodeLimit) {
  const lb = ctx.lowerBound(cube);
  let target = Math.min(cur.length, ceiling) - 1;
  while (target >= lb) {
    const s = searchLength(ctx, cube, target, nodeLimit);
    if (s === null) break;
    cur = s;
    target = cur.length - 1;
  }
  return cur;
}

/** Solve one cube on one axis. `bestLen` is the best length another axis
 *  already found (Infinity when this is the first axis). */
export function solveAxis(ctx, cube, opts, bestLen) {
  let sol = findFirst(ctx, cube, opts.maxLen, opts.maxDepth1, opts.firstNodeLimit);
  if (sol === null) {
    sol = findFirstFree(ctx, cube, opts.maxLen, opts.maxDepth1, opts.fallbackNodeLimit);
    if (sol === null) return null;
  }
  return improveBelow(ctx, cube, sol, bestLen, opts.rungNodeLimit);
}

// ---- tidying a solution --------------------------------------------------
// Merge neighbouring turns of one face (U U -> U2, U U' -> nothing) and
// let opposite faces commute past each other so more merges appear. The
// result is replayed before it is trusted.
export function canonicalize(moves) {
  let arr = moves.slice();
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 1 < arr.length; i++) {
      const a = arr[i], b = arr[i + 1];
      const fa = (a / 3) | 0, fb = (b / 3) | 0;
      if (fa === fb) {
        const pa = a % 3, pb = b % 3;
        const sum = (pa + 1 + pb + 1) % 4; // quarter turns, mod 4
        if (sum === 0) arr.splice(i, 2);
        else arr.splice(i, 2, fa * 3 + (sum - 1));
        changed = true;
        break;
      }
      // Opposite faces commute: swap them, then the loop above may merge.
      if (fb === fa + 3 || fa === fb + 3) {
        // Only swap when it brings equal faces together (a merge next round).
        if (i + 2 < arr.length && ((arr[i + 2] / 3) | 0) === fa) {
          arr[i] = b; arr[i + 1] = a;
          changed = true;
          break;
        }
      }
    }
  }
  return arr;
}

export function verifySolution(cube, moves) {
  return cube.clone().apply(moves).isSolved();
}

// ---- one cube, all three axes -------------------------------------------
export const DEFAULT_OPTS = {
  maxLen: 22,
  maxDepth1: 12,
  firstNodeLimit: 5000000,
  fallbackNodeLimit: 10000000,
  rungNodeLimit: 12000000,
  // Axes after the first only need to beat the best length found so far,
  // so they run on smaller budgets.
  laterFirstNodeLimit: 5000000,
  laterRungNodeLimit: 12000000,
};

export function solveCube(cube, opts = DEFAULT_OPTS) {
  let best = null;
  let j = 0;
  for (const ctx of AXES) {
    ctx.buildTables();
    const axisOpts = j === 0 ? opts : {
      ...opts,
      firstNodeLimit: opts.laterFirstNodeLimit ?? opts.firstNodeLimit,
      rungNodeLimit: opts.laterRungNodeLimit ?? opts.rungNodeLimit,
    };
    const sol = solveAxis(ctx, cube, axisOpts, best === null ? Infinity : best.length);
    // Only a solution that replays to solved counts: a search bug on one
    // axis must never discard a valid solution from another.
    if (sol !== null && verifySolution(cube, sol) && (best === null || sol.length < best.length)) best = sol;
    j++;
  }
  if (best === null) return null;
  const tidy = canonicalize(best);
  const out = verifySolution(cube, tidy) ? tidy : best;
  if (!verifySolution(cube, out)) return null; // never trust an unverified answer
  return out;
}

export function solveMovesText(moves) {
  return moves.map(moveName).join(' ');
}
