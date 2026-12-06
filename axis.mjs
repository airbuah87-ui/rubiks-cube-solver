// Axis-relative two-phase coordinates, built from scratch for this entry.
//
// Kociemba's two-phase algorithm is run against one pair of opposite faces
// (the UD axis): phase 1 orients every corner and edge against that axis
// and parks the four slice edges in the slice; phase 2 finishes with
// quarter turns of the axis faces and half turns of the rest. Which pair
// is the axis changes the search completely, so this module builds the
// whole coordinate machinery — coordinates, move tables and pruning tables
// — for any axis, from the cube's geometry. The standard axis (U/D) is
// just one of three; the other two are R/L and F/B.
//
// How a coordinate is read off a cube, for axis (A, B) with secondary
// pair (C, D):
// - twist: each corner's axis sticker (the sticker coloured A or B) sits
//   at some index of the corner slot's triple; twist is that index. From
//   the cubie state: (canonical index of the axis colour in the piece
//   + the piece's standard orientation) mod 3.
// - flip: each edge has a primary sticker (its A/B sticker, or its C/D
//   sticker when it has none) and each slot a primary facelet (on an A/B
//   face when the slot touches the axis, else on a C/D face). An edge is
//   flipped when its primary sticker is not on its slot's primary facelet.
// - slice: the four edges with no A/B colour, ranked by their slots.
// - corner permutation: axis-independent. The edge permutations split
//   into the eight edges that touch the axis and the four slice edges.

import { Cube, MOVE, CORNER_COLOR, EDGE_COLOR, CORNER_FACELET, EDGE_FACELET } from './cube.mjs';

const FACES = 'URFDLB';
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
const BINOM = [];
for (let n = 0; n <= 12; n++) {
  BINOM[n] = [];
  for (let k = 0; k <= 4; k++) {
    if (k === 0) BINOM[n][k] = 1;
    else if (k > n) BINOM[n][k] = 0;
    else BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
  }
}

function permRank(a, n) {
  let r = 0;
  for (let i = 0; i < n - 1; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (a[j] < a[i]) cnt++;
    r += cnt * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(r, n) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const a = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (r / f) | 0;
    r -= idx * f;
    a[i] = avail.splice(idx, 1)[0];
  }
  return a;
}

function bfsPrune(sizeA, sizeB, moveA, moveB, nMoves) {
  const total = sizeA * sizeB;
  const dist = new Int8Array(total).fill(-1);
  const queue = new Int32Array(total);
  dist[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s];
    const a = (s / sizeB) | 0;
    const b = s - a * sizeB;
    const baseA = a * nMoves, baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[baseA + m] * sizeB + moveB[baseB + m];
      if (dist[ns] === -1) { dist[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return dist;
}
function bfsSingle(size, move, nMoves) {
  const dist = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  dist[0] = 0;
  queue[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = queue[head++];
    const d = dist[s];
    const base = s * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = move[base + m];
      if (dist[ns] === -1) { dist[ns] = d + 1; queue[tail++] = ns; }
    }
  }
  return dist;
}

/**
 * Build the coordinate machinery for one axis.
 * A, B are the axis faces (opposite), C, D the secondary pair (opposite).
 * The remaining two faces are the third pair. Face indices: U=0, R=1,
 * F=2, D=3, L=4, B=5.
 */
export function makeAxis(A, B, C, D) {
  const axisSet = new Set([A, B]);
  const secSet = new Set([C, D]);
  const faceOf = (facelet) => (facelet / 9) | 0;

  // Canonical index of the axis colour in each corner piece's name.
  const nA = CORNER_COLOR.map((cc) => {
    for (let n = 0; n < 3; n++) if (axisSet.has(FACES.indexOf(cc[n]))) return n;
    throw new Error('corner piece without an axis colour');
  });
  // Canonical index of the primary colour in each edge piece's name:
  // its axis colour when it has one, else its secondary colour.
  const nP = EDGE_COLOR.map((ec) => {
    for (let n = 0; n < 2; n++) if (axisSet.has(FACES.indexOf(ec[n]))) return n;
    for (let n = 0; n < 2; n++) if (secSet.has(FACES.indexOf(ec[n]))) return n;
    throw new Error('edge piece without a primary colour');
  });
  // Primary facelet of each edge slot: on an axis face when the slot
  // touches the axis, else on a secondary face.
  const pf = EDGE_FACELET.map((fl) => {
    for (let n = 0; n < 2; n++) if (axisSet.has(faceOf(fl[n]))) return n;
    for (let n = 0; n < 2; n++) if (secSet.has(faceOf(fl[n]))) return n;
    throw new Error('edge slot without a primary facelet');
  });
  // Index of the axis facelet in each corner slot's triple: the slot's
  // three facelets are listed in U/D-first order, so for the UD axis this
  // is 0 everywhere, but for R/L or F/B the axis facelet sits at index 1
  // or 2. The twist measures the axis sticker against the axis facelet,
  // so this offset is part of the twist.
  const jA = CORNER_FACELET.map((fl) => {
    for (let n = 0; n < 3; n++) if (axisSet.has(faceOf(fl[n]))) return n;
    throw new Error('corner slot without an axis facelet');
  });
  // The cubie model's eo is measured against the U/D axis, so the way a
  // piece sits in its slot is eo XOR the standard primary indices. The
  // flip against this axis therefore needs those two correction terms;
  // for the UD axis they cancel, which is why flip was just eo there.
  const nPstd = EDGE_COLOR.map((ec) => {
    for (let n = 0; n < 2; n++) if (ec[n] === 'U' || ec[n] === 'D') return n;
    for (let n = 0; n < 2; n++) if (ec[n] === 'F' || ec[n] === 'B') return n;
    throw new Error('edge piece without a standard primary colour');
  });
  const pfStd = EDGE_FACELET.map((fl) => {
    for (let n = 0; n < 2; n++) { const f = faceOf(fl[n]); if (f === 0 || f === 3) return n; }
    for (let n = 0; n < 2; n++) { const f = faceOf(fl[n]); if (f === 2 || f === 5) return n; }
    throw new Error('edge slot without a standard primary facelet');
  });
  // The flip values of a valid cube always sum to this (mod 2).
  const FLIP_PARITY = (nP.reduce((a, b) => a + b, 0) + pf.reduce((a, b) => a + b, 0)
    + nPstd.reduce((a, b) => a + b, 0) + pfStd.reduce((a, b) => a + b, 0)) % 2;

  // Slice pieces (no axis colour) and slots (not touching the axis).
  const slicePieces = [], nonSlicePieces = [];
  for (let p = 0; p < 12; p++) {
    const hasAxis = [...EDGE_COLOR[p]].some((ch) => axisSet.has(FACES.indexOf(ch)));
    (hasAxis ? nonSlicePieces : slicePieces).push(p);
  }
  const sliceSlots = [], nonSliceSlots = [];
  for (let i = 0; i < 12; i++) {
    const touches = EDGE_FACELET[i].some((fl) => axisSet.has(faceOf(fl)));
    (touches ? nonSliceSlots : sliceSlots).push(i);
  }
  const slicePieceRank = new Map(slicePieces.map((p, i) => [p, i]));
  const nonSlicePieceRank = new Map(nonSlicePieces.map((p, i) => [p, i]));
  // Rank of the solved slice combination (the slice slots themselves):
  // the slice coordinate is the combination rank shifted so solved is 0.
  // For the UD axis this is 494 (the old 494-rank flip); for R/L it is
  // 49 and for F/B 20, so a fixed 494-rank flip would be wrong there.
  const R0 = BINOM[sliceSlots[0]][1] + BINOM[sliceSlots[1]][2]
    + BINOM[sliceSlots[2]][3] + BINOM[sliceSlots[3]][4];

  // Phase-2 moves: quarter turns of the axis faces, half turns of the rest.
  const others = [0, 1, 2, 3, 4, 5].filter((f) => f !== A && f !== B);
  const P2_MOVES = [A * 3, A * 3 + 1, A * 3 + 2, B * 3, B * 3 + 1, B * 3 + 2,
    ...others.map((f) => f * 3 + 1)];

  // ---- coordinates -----------------------------------------------------
  function twistOf(c) {
    let t = 0;
    for (let i = 0; i < 7; i++) t += (((nA[c.cp[i]] + c.co[i] - jA[i]) % 3) + 3) % 3 * POW3[6 - i];
    return t;
  }
  function flipOf(c) {
    let f = 0;
    for (let i = 0; i < 11; i++) f += ((nP[c.ep[i]] + c.eo[i] + pf[i] + nPstd[c.ep[i]] + pfStd[i]) % 2) * (1 << (10 - i));
    return f;
  }
  function sliceOf(c) {
    const q = [];
    for (let i = 0; i < 12; i++) if (slicePieceRank.has(c.ep[i])) q.push(i);
    const r = BINOM[q[0]][1] + BINOM[q[1]][2] + BINOM[q[2]][3] + BINOM[q[3]][4];
    return (r - R0 + 495) % 495;
  }
  function cornerPermOf(c) { return permRank(c.cp, 8); }
  function udEdgePermOf(c) {
    const a = nonSliceSlots.map((s) => nonSlicePieceRank.get(c.ep[s]));
    return permRank(a, 8);
  }
  function slicePermOf(c) {
    const a = sliceSlots.map((s) => slicePieceRank.get(c.ep[s]));
    return permRank(a, 4);
  }

  // ---- representative cubes (decode a coordinate) -----------------------
  function cubeFromTwist(t) {
    const tw = new Array(8).fill(0);
    let sum = 0;
    for (let i = 6; i >= 0; i--) { tw[i] = t % 3; sum += tw[i]; t = (t / 3) | 0; }
    tw[7] = (3 - (sum % 3)) % 3;
    const c = new Cube();
    for (let i = 0; i < 8; i++) c.co[i] = (((tw[i] - nA[i] + jA[i]) % 3) + 3) % 3;
    return c;
  }
  function cubeFromFlip(f) {
    const fl = new Array(12).fill(0);
    let sum = 0;
    for (let i = 0; i < 11; i++) { fl[i] = (f >> (10 - i)) & 1; sum += fl[i]; }
    fl[11] = (FLIP_PARITY + sum) % 2;
    const c = new Cube();
    for (let i = 0; i < 12; i++) c.eo[i] = (fl[i] + nP[i] + pf[i] + nPstd[i] + pfStd[i]) % 2;
    return c;
  }
  function epFromSlice(s) {
    const q = [0, 0, 0, 0];
    let rem = (s + R0) % 495;
    for (let k = 4; k >= 1; k--) {
      let v = k - 1;
      while (BINOM[v + 1][k] <= rem) v++;
      q[k - 1] = v;
      rem -= BINOM[v][k];
    }
    const ep = new Array(12);
    let si = 0, ui = 0;
    for (let i = 0; i < 12; i++) {
      if (si < 4 && q[si] === i) { ep[i] = slicePieces[si]; si++; }
      else { ep[i] = nonSlicePieces[ui]; ui++; }
    }
    return ep;
  }
  function cubeFromSlice(s) {
    const c = new Cube();
    c.ep = epFromSlice(s);
    return c;
  }

  const ctx = {
    name: `${FACES[A]}${FACES[B]}`,
    A, B, C, D, P2_MOVES,
    twistOf, flipOf, sliceOf, cornerPermOf, udEdgePermOf, slicePermOf,
    slicePieces, nonSlicePieces, sliceSlots, nonSliceSlots,
    nA, nP, pf, jA, FLIP_PARITY, // exposed for the semantic (facelet-level) tests
    built: false,
  };

  ctx.lowerBound = function (c) {
    const T = ctx;
    const tw = twistOf(c), fl = flipOf(c), sl = sliceOf(c);
    let lb = T.PRUN_ST[sl * 2187 + tw];
    if (T.PRUN_SF[sl * 2048 + fl] > lb) lb = T.PRUN_SF[sl * 2048 + fl];
    if (T.PRUN_TWIST[tw] > lb) lb = T.PRUN_TWIST[tw];
    if (T.PRUN_FLIP[fl] > lb) lb = T.PRUN_FLIP[fl];
    if (T.PRUN_SLICE[sl] > lb) lb = T.PRUN_SLICE[sl];
    return lb;
  };

  ctx.buildTables = function () {
    if (ctx.built) return ctx;
    // Twist / flip / slice move tables: representative cube, turn, re-read.
    ctx.TWIST_MOVE = new Uint16Array(2187 * 18);
    for (let t = 0; t < 2187; t++) {
      const base = cubeFromTwist(t);
      for (let m = 0; m < 18; m++) ctx.TWIST_MOVE[t * 18 + m] = twistOf(base.clone().turn(m));
    }
    ctx.FLIP_MOVE = new Uint16Array(2048 * 18);
    for (let f = 0; f < 2048; f++) {
      const base = cubeFromFlip(f);
      for (let m = 0; m < 18; m++) ctx.FLIP_MOVE[f * 18 + m] = flipOf(base.clone().turn(m));
    }
    ctx.SLICE_MOVE = new Uint16Array(495 * 18);
    for (let s = 0; s < 495; s++) {
      const base = cubeFromSlice(s);
      for (let m = 0; m < 18; m++) ctx.SLICE_MOVE[s * 18 + m] = sliceOf(base.clone().turn(m));
    }
    // Corner permutation, phase-2 moves only.
    ctx.CPERM_MOVE = new Uint16Array(40320 * 10);
    for (let p = 0; p < 40320; p++) {
      const cp = permUnrank(p, 8);
      for (let k = 0; k < 10; k++) {
        const mv = MOVE[P2_MOVES[k]];
        const ncp = new Array(8);
        for (let i = 0; i < 8; i++) ncp[i] = cp[mv.cp[i]];
        ctx.CPERM_MOVE[p * 10 + k] = permRank(ncp, 8);
      }
    }
    // UD-edge permutation, phase-2 moves only (slice pieces stay put).
    ctx.EPERM_MOVE = new Uint16Array(40320 * 10);
    for (let p = 0; p < 40320; p++) {
      const order = permUnrank(p, 8);
      const ep = new Array(12);
      nonSliceSlots.forEach((s, i) => { ep[s] = nonSlicePieces[order[i]]; });
      sliceSlots.forEach((s, i) => { ep[s] = slicePieces[i]; });
      for (let k = 0; k < 10; k++) {
        const mv = MOVE[P2_MOVES[k]];
        const a = nonSliceSlots.map((s) => nonSlicePieceRank.get(ep[mv.ep[s]]));
        ctx.EPERM_MOVE[p * 10 + k] = permRank(a, 8);
      }
    }
    // Slice-edge permutation, phase-2 moves only.
    ctx.SPERM_MOVE = new Uint8Array(24 * 10);
    for (let p = 0; p < 24; p++) {
      const order = permUnrank(p, 4);
      const ep = new Array(12);
      sliceSlots.forEach((s, i) => { ep[s] = slicePieces[order[i]]; });
      nonSliceSlots.forEach((s, i) => { ep[s] = nonSlicePieces[i]; });
      for (let k = 0; k < 10; k++) {
        const mv = MOVE[P2_MOVES[k]];
        const a = sliceSlots.map((s) => slicePieceRank.get(ep[mv.ep[s]]));
        ctx.SPERM_MOVE[p * 10 + k] = permRank(a, 4);
      }
    }
    // Pruning tables (breadth-first search at run time).
    ctx.PRUN_TWIST = bfsSingle(2187, ctx.TWIST_MOVE, 18);
    ctx.PRUN_FLIP = bfsSingle(2048, ctx.FLIP_MOVE, 18);
    ctx.PRUN_SLICE = bfsSingle(495, ctx.SLICE_MOVE, 18);
    ctx.PRUN_ST = bfsPrune(495, 2187, ctx.SLICE_MOVE, ctx.TWIST_MOVE, 18);
    ctx.PRUN_SF = bfsPrune(495, 2048, ctx.SLICE_MOVE, ctx.FLIP_MOVE, 18);
    ctx.PRUN_SC = bfsPrune(24, 40320, ctx.SPERM_MOVE, ctx.CPERM_MOVE, 10);
    ctx.PRUN_SE = bfsPrune(24, 40320, ctx.SPERM_MOVE, ctx.EPERM_MOVE, 10);
    ctx.built = true;
    return ctx;
  };

  return ctx;
}

/** The three axes: U/D, R/L, F/B. */
export const AXES = [
  makeAxis(0, 3, 2, 5), // U/D, secondary F/B
  makeAxis(1, 4, 2, 5), // R/L, secondary F/B
  makeAxis(2, 5, 0, 3), // F/B, secondary U/D
];
