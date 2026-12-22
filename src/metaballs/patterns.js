/* Pattern library. build(id, {W,H,amount,shape,seed}) → { p, pieces:[{n:[[x,y]], e:[[a,b]], size, team}], wrap:[px,py]|[px,0]…, radial }
 * p is the distance between two joined dots. Dots of different pieces are always at least p apart,
 * so nothing can touch by accident at any dot size. `wrap` periods repeat a piece so motion loops without a seam. */
export const PATTERNS = [
  ['drops', 'Drops'], ['duo', 'Duo'], ['chain', 'Chain'], ['circle', 'Circle'],
  ['repeat', 'Repeat'], ['scatter', 'Scatter'], ['random', 'Random'], ['branches', 'Branches'],
  ['bars', 'Bars'], ['diagonal', 'Diagonal'], ['waves', 'Waves'], ['steps', 'Steps'],
  ['spiral', 'Spiral'], ['square', 'Square'], ['rings', 'Rings'], ['burst', 'Burst'],
];
export const SHAPES = [['mixed', 'Mixed'], ['loop', 'Loop'], ['flower', 'Flower'], ['tripod', 'Tripod'], ['cross', 'Cross'], ['chevron', 'Chevron'], ['corner', 'Corner'], ['step', 'Step'], ['bar', 'Bar'], ['pair', 'Pair'], ['dot', 'Dot']];
/* free drops: no fixed joints, they join wherever they come close */
export const FREE = new Set(['drops', 'duo', 'chain', 'circle']);
export const SINGLE = new Set(['duo', 'chain', 'circle', 'spiral', 'square', 'rings', 'burst']);
export const HAS_SHAPES = new Set(['repeat', 'scatter']);

const s = Math.SQRT1_2, c3 = Math.cos(Math.PI / 6), chain = n => Array.from({ length: Math.max(0, n - 1) }, (_, i) => [i, i + 1]);
/* dots one unit apart, centred on 0,0 */
const SHAPE = {
  dot: { n: [[0, 0]], e: [] },
  pair: { n: [[-.5, 0], [.5, 0]], e: chain(2) },
  bar: { n: [[-1, 0], [0, 0], [1, 0]], e: chain(3) },
  corner: { n: [[-.5, .5], [-.5, -.5], [.5, -.5]], e: chain(3) },
  chevron: { n: [[-s, -s / 2], [0, s / 2], [s, -s / 2]], e: chain(3) },
  step: { n: [[-1, .5], [0, .5], [0, -.5], [1, -.5]], e: chain(4) },
  loop: { n: [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]], e: [...chain(4), [3, 0]] },
  flower: { n: [[0, -s], [s, 0], [0, s], [-s, 0]], e: [...chain(4), [3, 0]] },
  tripod: { n: [[0, 0], [0, -1], [c3, .5], [-c3, .5]], e: [[0, 1], [0, 2], [0, 3]] },
  cross: { n: [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]], e: [[0, 1], [0, 2], [0, 3], [0, 4]] },
};
const MIX = ['corner', 'bar', 'dot', 'chevron', 'loop', 'dot', 'step', 'pair', 'tripod', 'dot'];

export const rng = a => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (R, l) => l[(R() * l.length) | 0];
const mult = (v, m, min = m) => Math.max(min, Math.round(v / m) * m), wrapI = (v, m) => ((v % m) + m) % m;
const line = pts => ({ n: pts, e: chain(pts.length) });
/* split `total` slots into runs of dots with one empty slot after each */
function runs(R, total, sizes) {
  const o = []; let at = 0;
  while (at < total) { let m = Math.min(pick(R, sizes), total - at - 1); if (total - at - 1 - m === 1) m++; if (m < 1) break; o.push([at, m]); at += m + 1; }
  return o;
}
/* grow random pieces cell by cell on a wrapping lattice, keeping one empty cell round each */
function grow(R, cols, rows, sizes, dirs, okDir) {
  const own = new Map(), key = (c, r) => wrapI(c, cols) + ',' + wrapI(r, rows), out = [];
  const free = (q, id) => !own.has(key(...q)) && dirs(q[1]).every(d => { const w = own.get(key(q[0] + d[0], q[1] + d[1])); return w === undefined || w === id; });
  const order = Array.from({ length: cols * rows }, (_, i) => [R(), i]).sort((a, b) => a[0] - b[0]);
  for (const [, i] of order) {
    const st = [i % cols, (i / cols) | 0]; if (!free(st, -1)) continue;
    const id = out.length, n = [st], deg = [[]], e = [], want = sizes[id % sizes.length]; own.set(key(...st), id);
    for (let t = 0; t < 80 && n.length < want; t++) {
      const b = R() < .7 ? n.length - 1 : (R() * n.length) | 0, ds = dirs(n[b][1]), k = (R() * ds.length) | 0, q = [n[b][0] + ds[k][0], n[b][1] + ds[k][1]];
      if (!okDir(deg[b], k) || !free(q, id)) continue;
      own.set(key(...q), id); deg[b].push(k); deg.push([(k + ds.length / 2) % ds.length]); e.push([b, n.length]); n.push(q);
    }
    out.push({ n, e });
  }
  return out;
}

import { circleTrack, lineTrack } from './tracks.js';
/* `size` is each drop's radius relative to the Dot Size dial, `team` the drops that gather into one */
/* mix 0 = all drops alike, 50 = natural, 100 = tiny to huge */
const mixed = (v, mix = 50) => Math.max(.35, 1.2 + (v - 1.2) * (mix / 50));
/* a hand-drawn pattern: dots on whole grid spots round the centre, split into its joined-up parts.
 * tiles 1 = drawn once, 2 or 3 = repeated that many times across and down */
export const gridStep = (W, H, amount) => Math.min(W, H) / amount;
function drawn({ W, H, amount, own }) {
  const t = own.tiles || 1, p = gridStep(W, H, amount) / t, wrap = t > 1 ? [W / t, H / t] : [0, 0], ox = t > 1 ? W / t / 2 : W / 2, oy = t > 1 ? H / t / 2 : H / 2;
  const next = own.n.map(() => []), part = new Array(own.n.length).fill(-1), pieces = []; own.e.forEach(([a, b]) => { next[a].push(b); next[b].push(a); });
  own.n.forEach((_, i) => {
    if (part[i] >= 0) return; const l = [i]; part[i] = pieces.length;
    for (let k = 0; k < l.length; k++) for (const j of next[l[k]]) if (part[j] < 0) { part[j] = pieces.length; l.push(j); }
    const at = new Map(l.map((q, k) => [q, k]));
    pieces.push({ n: l.map(q => [ox + own.n[q][0] * p, oy + own.n[q][1] * p]), e: own.e.filter(([a]) => at.has(a)).map(([a, b]) => [at.get(a), at.get(b)]) });
  });
  return { p, pieces, wrap };
}

const BUILD = {
  own: drawn,
  drops({ W, H, amount, seed, mix }) {
    const p = Math.sqrt(W * H) / amount, R = rng(seed), n = Math.max(3, Math.round((amount * amount) / 5.2)), at = [], pieces = [];
    const far = (a, b) => { const x = Math.abs(a[0] - b[0]) % W, y = Math.abs(a[1] - b[1]) % H; return Math.hypot(Math.min(x, W - x), Math.min(y, H - y)); };
    /* big drops first, each in the roomiest of a few random places; then about half of the small ones sit against a neighbour */
    for (let i = 0; i < n; i++) {
      const size = mixed(2.1 - 1.35 * Math.pow((i + .5) / n, .6), mix), snug = i > n * .3 && R() < .6; let best = null, bv = -1e9;
      for (let t = 0; t < 40; t++) {
        let q = [R() * W, R() * H]; const o = snug && pick(R, at);
        if (o) { const a = R() * Math.PI * 2, d = (o.size + size) * p * (.4 + R() * .07); q = [wrapI(o.q[0] + d * Math.cos(a), W), wrapI(o.q[1] + d * Math.sin(a), H)]; }
        const room = Math.min(p * 9, ...at.filter(k => k !== o).map(k => far(k.q, q) - (k.size + size) * p * .38)); if (room > bv) { bv = room; best = q; }
      }
      at.push({ q: best, size });
    }
    /* teams of two to four neighbours */
    const left = new Set(at.keys());
    for (const i of at.keys()) {
      if (!left.has(i)) continue; left.delete(i);
      const want = 1 + ((R() * 3) | 0), mates = [...left].map(j => [Math.hypot(at[j].q[0] - at[i].q[0], at[j].q[1] - at[i].q[1]), j]).filter(m => m[0] < p * 3.6).sort((a, b) => a[0] - b[0]).slice(0, want).map(m => m[1]);
      mates.forEach(j => left.delete(j)); const l = [i, ...mates];
      pieces.push({ n: l.map(j => at[j].q), size: l.map(j => at[j].size), e: [] });
    }
    return { p, pieces, wrap: [W, H] };
  },
  duo({ W, H }) {
    const p = Math.min(W, H) * .4; return { p, pieces: [{ n: [[W / 2 - p * .72, H / 2], [W / 2 + p * .72, H / 2]], e: [], turn: .5, on: lineTrack([[W / 2 - p * .72, H / 2], [W / 2 + p * .72, H / 2]]), s: [0, p * 1.44] }], wrap: [0, 0] };
  },
  chain({ W, H, amount, nodes }) {
    const n = nodes || Math.max(2, Math.round(amount / 3)) * 2, m = Math.ceil(n / 2), p = Math.min((W * .8) / n, Math.min(W, H) * .3), x0 = W / 2 - (n * p) / 2, on = lineTrack([[x0 + p / 2, H / 2], [x0 + (n - .5) * p, H / 2]]), pieces = [];
    /* gathers in pairs; an odd one joins the last pair */
    for (let i = 0; i < n;) { const c = n - i === 3 ? 3 : Math.min(2, n - i), from = i; pieces.push({ n: Array.from({ length: c }, (_, j) => [x0 + (from + j + .5) * p, H / 2]), e: [], beat: pieces.length / m, on, s: Array.from({ length: c }, (_, j) => (from + j) * p) }); i += c; }
    return { p, pieces, wrap: [0, 0] };
  },
  circle({ W, H, amount, nodes }) {
    const m = nodes || Math.max(3, Math.round(amount * .6)), rad = Math.min(W, H) * .32, p = Math.min(rad * .95, 2 * rad * Math.sin(Math.PI / m));
    return { p, pieces: [{ n: Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2 - Math.PI / 2; return [W / 2 + rad * Math.cos(a), H / 2 + rad * Math.sin(a)]; }), e: [], turn: 1 / m, on: circleTrack(W / 2, H / 2, rad), s: Array.from({ length: m }, (_, i) => ((i / m) * Math.PI * 2 - Math.PI / 2) * rad), cap: rad * .5 }], wrap: [0, 0] };
  },
  repeat({ W, H, amount, shape }) {
    const kinds = shape === 'mixed' ? ['loop', 'chevron', 'bar', 'corner'] : [shape];
    const ext = (i, k) => { const v = SHAPE[k].n.map(q => q[i]); return Math.max(...v) - Math.min(...v); };
    const w = Math.max(...kinds.map(k => ext(0, k))), h = Math.max(...kinds.map(k => ext(1, k)));
    const cols = shape === 'mixed' ? mult(amount / (w + 1.7), 2) : Math.max(1, Math.round(amount / (w + 1.7))), cw = W / cols, p = cw / (w + 1.7);
    const rows = mult(H / (p * (h + 1.35)), shape === 'mixed' ? 4 : 2), ch = H / rows, pieces = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const k = kinds[wrapI(x * 2 + y, kinds.length)], flip = y % 2 && (k === 'tripod' || k === 'step') ? -1 : 1;
      const cx = (x + .5 + (y % 2) / 2) * cw, cy = (y + .5) * ch;
      pieces.push({ n: SHAPE[k].n.map(([a, b]) => [cx + a * p, cy + b * p * flip]), e: SHAPE[k].e });
    }
    return { p, pieces, wrap: [W, H] };
  },
  scatter({ W, H, amount, shape, seed }) {
    const p = W / amount, R = rng(seed), placed = [], list = shape === 'mixed' ? MIX : [shape, shape, 'dot'];
    const far = (a, b) => { const x = Math.abs(a[0] - b[0]) % W, y = Math.abs(a[1] - b[1]) % H; return Math.hypot(Math.min(x, W - x), Math.min(y, H - y)); };
    const target = Math.round((W * H) / (p * p * 6.2)); let k = 0, miss = 0;
    for (let t = 0; t < 9000 && placed.length < target; t++) {
      const sh = SHAPE[list[k % list.length]], cx = R() * W, cy = R() * H, turn = ((R() * 4) | 0) * Math.PI / 2, co = Math.round(Math.cos(turn)), si = Math.round(Math.sin(turn));
      const n = sh.n.map(([a, b]) => [cx + (a * co - b * si) * p, cy + (a * si + b * co) * p]);
      if (placed.every(q => q.n.every(a => n.every(b => far(a, b) > p * 1.42)))) { placed.push({ n, e: sh.e }); k++; miss = 0; } else if (++miss > 400) { k++; miss = 0; }
    }
    return { p, pieces: placed, wrap: [W, H] };
  },
  random({ W, H, amount, seed }) {
    const cols = Math.max(4, Math.round(amount)), p = W / cols, rows = Math.max(4, Math.ceil(H / p - .05)), oy = (H - rows * p) / 2, D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const pieces = grow(rng(seed), cols, rows, [5, 1, 4, 3, 2, 1], () => D, () => true).map(({ n }) => {
      const e = []; n.forEach((a, i) => n.forEach((b, j) => { if (j > i && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1) e.push([i, j]); }));
      return { n: n.map(([x, y]) => [(x + .5) * p, oy + (y + .5) * p]), e };
    });
    return { p, pieces, wrap: [W, rows * p] };
  },
  branches({ W, H, amount, seed }) {
    const cols = Math.max(5, Math.round(amount * 1.1)), p = W / cols, hh = p * Math.sqrt(3) / 2, rows = mult(Math.ceil(H / hh), 2), oy = (H - rows * hh) / 2;
    const odd = y => wrapI(y, 2), dirs = y => { const o = odd(y); return [[1, 0], [o, 1], [o - 1, 1], [-1, 0], [o - 1, -1], [o, -1]]; };
    const pieces = grow(rng(seed), cols, rows, [5, 1, 4, 3, 6, 1, 2], dirs, (deg, d) => deg.every(q => { const w = Math.abs(q - d); return Math.min(w, 6 - w) === 2; }))
      .map(({ n, e }) => ({ n: n.map(([x, y]) => [(x + .25 + odd(y) * .5) * p, oy + (y + .5) * hh]), e }));
    return { p, pieces, wrap: [W, rows * hh] };
  },
  bars({ W, H, amount, seed }) {
    const R = rng(seed), n = Math.max(5, Math.round((amount * H) / W)), p = H / n, cols = Math.max(2, Math.round(W / (p * 1.6))), cw = W / cols, pieces = [];
    for (let c = 0; c < cols; c++) { const off = (R() * n) | 0; for (const [at, m] of runs(R, n, [1, 2, 3, 4, 5, 3])) pieces.push({ ...line(Array.from({ length: m }, (_, i) => [(c + .5) * cw, (off + at + i + .5) * p])) }); }
    return { p, pieces, wrap: [W, H] };
  },
  diagonal({ W, H, amount, seed }) {
    const cols = mult(amount, 4, 4), u = W / cols, rows = mult(Math.ceil(H / u), 4, 4), R = rng(seed), pieces = [], oy = (H - rows * u) / 2;
    const seen = new Set();
    for (let k = 0; k < cols; k += 4) {
      if (seen.has(k + ',0')) continue;
      const orbit = []; let x = k, y = 0;
      do { orbit.push([x, y]); seen.add(wrapI(x, cols) + ',' + wrapI(y, rows)); x++; y--; } while (!(wrapI(x, cols) === k && wrapI(y, rows) === 0) && orbit.length < cols * rows);
      const off = (R() * orbit.length) | 0, L = orbit.length, at = i => { const q = orbit[i % L], t = Math.floor(i / L); return [q[0] + t * L, q[1] - t * L]; };
      for (const [a, m] of runs(R, L, [1, 3, 5, 2, 4, 6])) pieces.push(line(Array.from({ length: m }, (_, i) => { const q = at(off + a + i); return [(q[0] + .5) * u, oy + (q[1] + .5) * u]; })));
    }
    return { p: u * Math.SQRT2, pieces, wrap: [W, rows * u] };
  },
  waves({ W, H, amount }) {
    const cols = mult(amount, 4, 4), u = W / cols, rows = Math.max(1, Math.round(H / u / 4)), gap = H / rows, pieces = [];
    for (let y = 0; y < rows; y++) { const i0 = -cols - 2; pieces.push({ ...line(Array.from({ length: cols * 3 + 5 }, (_, i) => [(i + i0) * u, (y + .5) * gap + ([0, 1, 2, 1][wrapI(i + i0, 4)] - 1) * u])), key: i => wrapI(i + i0, cols) + y * 1009 }); }
    return { p: u * Math.SQRT2, pieces, wrap: [0, H] };
  },
  steps({ W, H, amount }) {
    const cols = mult(amount, 6, 6), p = W / cols, rows = Math.ceil(H / p) + 1, oy = (H - rows * p) / 2, pieces = [];
    for (let k = -rows - cols - 6; k < cols * 2 + 6; k += 6) {
      const pts = []; for (let i = -2; i <= rows + 1; i++) pts.push([k + i, i], [k + i + 1, i]);
      pieces.push({ ...line(pts.map(([x, y]) => [(x + .5) * p, oy + (y + .5) * p])), key: i => i + wrapI(k, cols) * 997 });
      for (let i = 0; i < rows; i += 2) pieces.push({ n: [[(k + i + 4) * p, oy + (i + .5) * p]], e: [] });
    }
    return { p, pieces, wrap: [0, 0] };
  },
  spiral({ W, H, amount, seed }) {
    const R = rng(seed), p = Math.min(W, H) / amount, max = Math.min(W, H) * .43, g = p * 1.55, b = g / (Math.PI * 2), pts = []; let th = 2.6;
    while (b * th < max) { const r = b * th; pts.push([W / 2 + r * Math.cos(th), H / 2 + r * Math.sin(th)]); let lo = 0, hi = 2; const [x, y] = pts.at(-1); for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2, q = b * (th + m); (Math.hypot(W / 2 + q * Math.cos(th + m) - x, H / 2 + q * Math.sin(th + m) - y) < p ? lo = m : hi = m); } th += lo; }
    const pieces = [], on = lineTrack(pts); let i = 0; while (i < pts.length) { const m = Math.min(pick(R, [1, 3, 5, 8, 4, 1, 6]), pts.length - i); pieces.push({ ...line(pts.slice(i, i + m)), on, s: on.cum.slice(i, i + m) }); i += m; }
    return { p, pieces, wrap: [0, 0], radial: true, curve: true };
  },
  square({ W, H, amount }) {
    const n = Math.max(3, Math.floor((amount - 1) / 2) * 2 - 1), p = Math.min(W, H) / (n + 1.8), pts = [[0, 0]], D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let d = 0;
    const lens = [n - 1]; for (let L = n - 1; L > 0; L -= 2) lens.push(L, L); 
    for (const L of lens) { for (let i = 0; i < L; i++) { const q = pts.at(-1); pts.push([q[0] + D[d][0], q[1] + D[d][1]]); } d = (d + 1) % 4; }
    const o = (n - 1) / 2; return { p, pieces: [line(pts.map(([x, y]) => [W / 2 + (x - o) * p, H / 2 + (y - o) * p]))], wrap: [0, 0], radial: true };
  },
  rings({ W, H, amount, seed }) {
    const R = rng(seed), p = Math.min(W, H) / amount, max = Math.min(W, H) * .43, count = Math.max(1, Math.round(max / (p * 1.6))), pieces = [{ n: [[W / 2, H / 2]], e: [] }];
    for (let k = 1; k <= count; k++) {
      const rad = (max * k) / count, m = Math.max(3, Math.floor(Math.PI / Math.asin(Math.min(1, p / 2 / rad)))), a0 = R() * 6, at = i => { const a = a0 + (i / m) * Math.PI * 2; return [W / 2 + rad * Math.cos(a), H / 2 + rad * Math.sin(a)]; };
      const style = (k + (seed % 3)) % 3, on = circleTrack(W / 2, H / 2, rad, k % 2 ? 1 : -1), s = i => (a0 + (i / m) * Math.PI * 2) * rad;
      if (style === 0) for (let i = 0; i < m; i++) pieces.push({ n: [at(i)], e: [], on, s: [s(i)], cap: p * .75 });
      else { let i = 0; while (i < m) { const q = Math.min(pick(R, style === 1 ? [4, 6, 8] : [2, 3, 1, 4]), m - i); pieces.push({ ...line(Array.from({ length: q }, (_, j) => at(i + j))), on, s: Array.from({ length: q }, (_, j) => s(i + j)), cap: p * .75 }); i += q; } }
    }
    return { p, pieces, wrap: [0, 0], radial: true, curve: true };
  },
  burst({ W, H, amount, seed }) {
    const R = rng(seed), max = Math.min(W, H) * .44, len = Math.max(3, Math.round(amount * .56)), p = max / len, pieces = [{ n: [[W / 2, H / 2]], e: [] }];
    let rays = 12, from = 2.1, step = 0; const add = (count, shift, start) => {
      const parts = []; let at = start; while (at <= len + .01) { const m = Math.min(pick(R, [3, 1, 2, 4]), Math.floor(len - at + 1.01)); parts.push([at, m]); at += m; }
      for (let i = 0; i < count; i++) { const a = ((i + shift) / count) * Math.PI * 2; for (const [b, m] of parts) pieces.push(line(Array.from({ length: m }, (_, j) => [W / 2 + (b + j) * p * Math.cos(a), H / 2 + (b + j) * p * Math.sin(a)]))); }
    };
    add(6, 0, from); add(6, .5, from + .9);
    while ((from = 1.12 / (2 * Math.sin(Math.PI / rays / 2))) < len && step++ < 3) { add(rays, .5, from); rays *= 2; }
    return { p, pieces, wrap: [0, 0], radial: true };
  },
};

/* just a few nodes, large and centred: a joined-up bit of the pattern, or a small huddle of drops */
function few(id, o) {
  const { W, H, nodes: N, seed } = o, side = Math.min(W, H), R = rng(seed ^ 0x2f6e2b1);
  if (id === 'drops') {
    const p = (side * .42) / Math.sqrt(N), n = [], size = Array.from({ length: N }, (_, i) => mixed(1.75 - .95 * (i / Math.max(1, N - 1)) + (R() - .5) * .25, o.mix));
    for (let i = 0; i < N; i++) {
      let best = [0, 0], bv = -1e9;
      for (let t = 0; i && t < 40; t++) { const k = (R() * i) | 0, a = R() * Math.PI * 2, d = (size[i] + size[k]) * p * (.4 + R() * .12), q = [n[k][0] + d * Math.cos(a), n[k][1] + d * Math.sin(a)], room = Math.min(p, ...n.map((m, j) => (j === k ? 1e9 : Math.hypot(m[0] - q[0], m[1] - q[1]) - (size[i] + size[j]) * p * .38))) - .25 * Math.hypot(...q); if (room > bv) { bv = room; best = q; } }
      n.push(best);
    }
    return fit({ p, pieces: [{ n, size, e: [], beat: 0, whole: true }], wrap: [0, 0] }, W, H);
  }
  const b = BUILD[id]({ ...o, amount: 10 }), next = b.pieces.map(pc => { const l = pc.n.map(() => []); pc.e.forEach(([i, j]) => { l[i].push(j); l[j].push(i); }); return l; });
  const roomy = b.pieces.map((_, i) => i).filter(i => b.pieces[i].n.length >= N), left = new Set(b.pieces.keys()), n = [], e = [];
  let at = roomy.length ? pick(R, roomy) : [...left].sort((i, j) => b.pieces[j].n.length - b.pieces[i].n.length)[0];
  while (n.length < N && at !== undefined) {
    left.delete(at); const pc = b.pieces[at], put = new Map(), queue = [(R() * pc.n.length) | 0];
    while (queue.length && n.length < N) { const i = queue.shift(); if (put.has(i)) continue; put.set(i, n.length); n.push(pc.n[i]); queue.push(...next[at][i]); }
    for (const [i, j] of pc.e) if (put.has(i) && put.has(j)) e.push([put.get(i), put.get(j)]);
    let bd = 1e9; at = undefined;
    for (const k of left) for (const q of b.pieces[k].n) for (const m of n) { const d = Math.hypot(q[0] - m[0], q[1] - m[1]); if (d < bd) { bd = d; at = k; } }
  }
  return fit({ p: b.p, pieces: [{ n, e, beat: 0, whole: true }], wrap: [0, 0], curve: b.curve }, W, H);
}
/* centre it and scale it to a comfortable size on the canvas */
function fit(b, W, H) {
  const { n } = b.pieces[0], of = i => { const v = n.map(q => q[i]); return [Math.min(...v), Math.max(...v)]; }, [x0, x1] = of(0), [y0, y1] = of(1);
  const k = Math.min((W * .66) / (x1 - x0 + b.p), (H * .66) / (y1 - y0 + b.p), (Math.min(W, H) * .32) / b.p);
  b.pieces[0].n = n.map(([x, y]) => [W / 2 + (x - (x0 + x1) / 2) * k, H / 2 + (y - (y0 + y1) / 2) * k]); b.p *= k; return b;
}

export function build(id, o) {
  const b = o.nodes && id !== 'own' && (id === 'drops' || !FREE.has(id)) ? few(id, o) : BUILD[id](o), W = o.W, H = o.H, R0 = Math.hypot(W, H) / 2;
  /* per-dot place in the ripple (0–1, continuous across the wrap) and a stable random number per link */
  /* random sizes: every dot its own, never so big that two neighbours run together by accident */
  const RS = rng((o.seed ^ 0x3c6ef372) | 0), free = FREE.has(id);
  if (o.mix > 0 && id !== 'drops') for (const pc of b.pieces) {
    pc.size = pc.n.map(() => { const v = RS() * 2 - 1; return free ? Math.max(.3, 1 + v * .75 * (o.mix / 100)) : Math.max(.3, 1 + Math.min(.38, (v > 0 ? v * .5 : v) * (o.mix / 100))); });
    if (pc.turn) pc.turn = id === 'duo' ? 1 : 0; // unlike drops only match up again after a full turn
  }
  b.pieces.forEach((pc, i) => {
    pc.ph = pc.n.map(([x, y]) => (b.radial ? Math.hypot(x - W / 2, y - H / 2) / R0 : x / (b.wrap[0] || W) + y / (b.wrap[1] || H)));
    pc.rnd = pc.e.map((_, j) => { const k = pc.key ? pc.key(j) : j; return rng(((o.seed + 1) * 7919) ^ ((pc.key ? 0 : i + 1) * 104729) ^ (k * 15485863))(); });
  });
  return b;
}
