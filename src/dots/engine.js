/* Dot field engine.
 * A grid (square or hex) → a mask of active cells (from a pattern) → a size per cell →
 * geometry: an outer shape per cell, bridges between active neighbours, gap fills between
 * groups of active cells, and a hole per cell.
 * Preview draws outer pieces and holes through an SVG mask (instant). Export merges the
 * outer pieces into one path with paper.js and adds the holes as inner subpaths (even-odd),
 * which is exactly what the preview shows. */
import paper from 'paper/dist/paper-core';

const P = paper;
P.setup(new P.Size(1, 1));
P.settings.insertItems = false;
const SQ3 = Math.sqrt(3);
const f2 = n => Math.round(n * 100) / 100;

/* ---------- random + noise ---------- */
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeNoise(seed) {
  const R = rng(seed), perm = new Uint8Array(512), val = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = R(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const sm = t => t * t * (3 - 2 * t), h = (x, y) => val[perm[(x & 255) + perm[y & 255]]];
  const n2 = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  return (x, y, oct = 1) => { let s = 0, amp = 1, f = 1, norm = 0; for (let o = 0; o < oct; o++) { s += amp * n2(x * f + o * 17.3, y * f - o * 9.1); norm += amp; amp *= 0.5; f *= 2; } return s / norm; };
}

/* ---------- grid ---------- */
export function makeGrid({ cols, rows, pitch: p, layout }) {
  const hex = layout === 'hex', rowH = hex ? p * SQ3 / 2 : p, cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ c, r, x: c * p + (hex && r % 2 ? p / 2 : 0), y: r * rowH });
  const at = (c, r) => (c >= 0 && c < cols && r >= 0 && r < rows ? r * cols + c : -1);
  const pairs = [], faces = [], adj = cells.map(() => []);
  const link = (a, b) => { if (a < 0 || b < 0) return; pairs.push([a, b]); adj[a].push(b); adj[b].push(a); };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = at(c, r);
    if (!hex) {
      link(i, at(c + 1, r)); link(i, at(c, r + 1));
      const q = [i, at(c + 1, r), at(c + 1, r + 1), at(c, r + 1)]; if (q.every(k => k >= 0)) faces.push(q);
    } else {
      const bl = r % 2 ? at(c, r + 1) : at(c - 1, r + 1), br = r % 2 ? at(c + 1, r + 1) : at(c, r + 1);
      link(i, at(c + 1, r)); link(i, bl); link(i, br);
      const t1 = [i, at(c + 1, r), br], t2 = [i, br, bl];
      if (t1.every(k => k >= 0)) faces.push(t1);
      if (t2.every(k => k >= 0)) faces.push(t2);
    }
  }
  /* 8-neighbourhood (square) / 6 (hex) for smoothing; adj (4 / 6) for distances */
  const ring = cells.map(({ c, r }, i) => hex ? adj[i] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([dc, dr]) => at(c + dc, r + dr)).filter(k => k >= 0));
  const width = (cols - 1) * p + (hex && rows > 1 ? p / 2 : 0), height = (rows - 1) * rowH;
  const nearest = (x, y) => {
    const r = Math.round(y / rowH), rr = Math.max(0, Math.min(rows - 1, r));
    const c = Math.round((x - (hex && rr % 2 ? p / 2 : 0)) / p);
    let best = -1, bd = Infinity;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const k = at(c + dc, rr + dr); if (k < 0) continue; const d = (cells[k].x - x) ** 2 + (cells[k].y - y) ** 2; if (d < bd) { bd = d; best = k; } }
    return bd <= (p * 0.75) ** 2 ? best : -1;
  };
  /* faces grouped into row strips, ordered left to right: consecutive filled faces in a strip
   * form one convex trapezoid, which keeps the export merge small */
  const strips = Array.from({ length: Math.max(0, rows - 1) }, () => []), faceCount = new Uint8Array(cells.length);
  faces.forEach((f, k) => {
    const r = Math.min(...f.map(i => cells[i].r)), cx = f.reduce((a, i) => a + cells[i].x, 0) / f.length;
    strips[r].push([cx, k]); f.forEach(i => faceCount[i]++);
  });
  strips.forEach(sr => sr.sort((a, b) => a[0] - b[0]));
  return { cells, pairs, faces, strips: strips.map(sr => sr.map(e => e[1])), faceCount, adj, ring, width, height, rowH, hex, cols, rows, p, nearest };
}

/* ---------- patterns → mask ---------- */
const SHAPES = {
  circle: (X, Y, o) => Math.hypot(X, Y) < o.size,
  ring: (X, Y, o) => Math.abs(Math.hypot(X, Y) - o.size * 0.72) < o.size * o.thickness * 0.4,
  diamond: (X, Y, o) => Math.abs(X) + Math.abs(Y) < o.size,
  heart: (X, Y, o) => { const x = X / o.size * 1.25, y = -Y / o.size * 1.25 + 0.25; return (x * x + y * y - 1) ** 3 - x * x * y ** 3 < 0; },
  star: (X, Y, o) => { const a = Math.atan2(Y, X), k = Math.max(3, Math.round(o.points)); return Math.hypot(X, Y) < o.size * (0.55 + 0.45 * Math.cos(k * a + Math.PI / 2)); },
  cross: (X, Y, o) => { const t = o.size * o.thickness * 0.5; return (Math.abs(X) < t && Math.abs(Y) < o.size) || (Math.abs(Y) < t && Math.abs(X) < o.size); },
  wave: (X, Y, o) => Math.abs(Y - o.size * 0.45 * Math.sin(X * Math.PI * 1.5)) < o.size * o.thickness * 0.45 && Math.abs(X) < 1.05,
};
export const SHAPE_NAMES = Object.keys(SHAPES);

/* raster helpers for text and images: returns a sampler (u, v) → 0..1 darkness/ink */
export function rasterText(text, font, weight, fit, aspect) {
  const W = 600, H = Math.max(20, Math.round(W / aspect)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), lines = String(text || ' ').split('\n');
  g.fillStyle = '#000'; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  let size = 100; g.font = `${weight} ${size}px "${font}", Inter, sans-serif`;
  const mw = Math.max(...lines.map(l => g.measureText(l || ' ').width)), lh = size * 0.95;
  size = Math.min(size * (W * fit) / mw, size * (H * fit) / (lh * lines.length));
  g.font = `${weight} ${size}px "${font}", Inter, sans-serif`;
  const m = g.measureText('H'), cap = m.actualBoundingBoxAscent || size * 0.7, lh2 = size * 0.95, total = cap + lh2 * (lines.length - 1);
  lines.forEach((l, k) => g.fillText(l, W / 2, (H - total) / 2 + cap + k * lh2));
  const d = g.getImageData(0, 0, W, H).data;
  return (u, v) => { const x = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1)))), y = Math.min(H - 1, Math.max(0, Math.round(v * (H - 1)))); return d[(y * W + x) * 4 + 3] / 255; };
}
export function rasterImage(img, aspect) {
  const W = 400, H = Math.max(10, Math.round(W / aspect)), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), s = Math.max(W / img.width, H / img.height);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
  const d = g.getImageData(0, 0, W, H).data;
  return (u, v) => { const x = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1)))), y = Math.min(H - 1, Math.max(0, Math.round(v * (H - 1)))), k = (y * W + x) * 4; return 1 - (0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]) / 255; };
}

export function makeMask(grid, pattern, o, seed, samplers) {
  const { cells, width, height, cols, rows } = grid, n = cells.length, m = new Uint8Array(n), R = rng(seed);
  const uv = i => [width ? cells[i].x / width : 0.5, height ? cells[i].y / height : 0.5];
  const asp = width / Math.max(1, height);
  if (pattern === 'blobs') {
    const nz = makeNoise(seed);
    for (let i = 0; i < n; i++) { const [u, v] = uv(i); m[i] = nz(u * o.scale * Math.max(1, asp) / o.stretch, v * o.scale * Math.max(1, 1 / asp), o.detail) > 1 - o.amount ? 1 : 0; }
  } else if (pattern === 'bars') {
    const bw = Math.max(1, Math.round(o.barWidth)), lens = [];
    for (let g = 0; g * bw < cols + 1; g++) lens.push(R() < o.gaps ? 0 : o.minLength + R() * Math.max(0, o.maxLength - o.minLength));
    const jit = cells.map(() => (R() - 0.5) * 2 * o.ragged);
    for (let i = 0; i < n; i++) {
      const { c, r } = cells[i], L = lens[Math.floor(c / bw)] * rows + jit[c] * 2;
      if (L <= 0.3) continue;
      const a = o.anchor, mid = (rows - 1) / 2;
      m[i] = (a === 'top' ? r < L : a === 'bottom' ? rows - 1 - r < L : a === 'middle' ? Math.abs(r - mid) < L / 2 : (Math.floor(c / bw) % 2 ? r < L : rows - 1 - r < L)) ? 1 : 0;
    }
  } else if (pattern === 'text' || pattern === 'image') {
    const s = samplers[pattern];
    if (s) for (let i = 0; i < n; i++) { const [u, v] = uv(i); let t = s(u, v); if (pattern === 'image') t = Math.min(1, Math.max(0, (t - 0.5) * o.contrast + 0.5)); m[i] = t > (pattern === 'text' ? 0.5 : 1 - o.threshold) ? 1 : 0; }
  } else if (pattern === 'shape') {
    const f = SHAPES[o.shape] || SHAPES.circle, sc = Math.min(width, height) / 2 || 1;
    for (let i = 0; i < n; i++) { const X = (cells[i].x - width / 2) / sc, Y = (cells[i].y - height / 2) / sc; m[i] = f(X, Y, o) ? 1 : 0; }
  } else if (pattern === 'scatter') {
    for (let i = 0; i < n; i++) m[i] = R() < o.density ? 1 : 0;
    for (let it = 0; it < o.smoothing; it++) {
      const nx = new Uint8Array(n); // majority vote over the cell and its neighbours
      for (let i = 0; i < n; i++) { let k = m[i]; for (const j of grid.ring[i]) k += m[j]; const t = grid.ring[i].length + 1; nx[i] = 2 * k > t ? 1 : 2 * k < t ? 0 : m[i]; }
      m.set(nx);
    }
  } else if (pattern === 'rings') {
    /* concentric rings or an n-armed spiral, measured in cells from a movable centre.
     * wobble bends the bands with noise; gaps break each band into arcs */
    const nz = makeNoise(seed + 5), p = grid.p, cx = o.centerX * width, cy = o.centerY * height;
    const sp = Math.max(1, o.spacing), arms = Math.max(1, Math.round(o.arms)), cut = 0.15 + 0.7 * o.gaps;
    for (let i = 0; i < n; i++) {
      const X = (cells[i].x - cx) / p, Y = (cells[i].y - cy) / p, a = Math.atan2(Y, X);
      let d = Math.hypot(X, Y) + o.wobble * sp * (nz(cells[i].x / p * 0.05 * o.wobbleScale, cells[i].y / p * 0.05 * o.wobbleScale, 2) - 0.5) * 2;
      const ph = o.form === 'spiral' ? d / sp - arms * a / (2 * Math.PI) : d / sp, ring = Math.floor(ph);
      let on = (ph - ring) * sp < o.thickness && d >= o.innerGap;
      if (on && o.gaps > 0) { const k = o.gapScale * (1 + Math.abs(ring) * 0.25); on = nz(Math.cos(a) * k + ring * 3.7 + 50, Math.sin(a) * k + ring * 5.3 + 50) >= cut; }
      m[i] = on ? 1 : 0;
    }
  } else if (pattern === 'fill') {
    for (let i = 0; i < n; i++) m[i] = o.start === 'full' ? 1 : 0;
  }
  if (o.invert) for (let i = 0; i < n; i++) m[i] ^= 1;
  /* variation, for every pattern: ragged eats into edges, dropout removes cells anywhere */
  const V = rng(seed + 4242);
  if (o.ragged > 0) {
    const full = grid.hex ? 6 : 4, edge = [];
    for (let i = 0; i < n; i++) if (m[i] && (grid.adj[i].length < full || grid.adj[i].some(j => !m[j]))) edge.push(i);
    /* bite only into the outer edge, and only cells with enough neighbours left, so thin bands thin out but don't vanish */
    for (const i of edge) { const kept = grid.adj[i].filter(j => m[j]).length; if (kept >= 2 && V() < o.ragged) m[i] = 0; }
  }
  if (o.dropout > 0) for (let i = 0; i < n; i++) if (m[i] && V() < o.dropout) m[i] = 0;
  return m;
}

/* ---------- size per cell (0..1) ---------- */
export function makeSizes(grid, mask, st, seed, samplers) {
  const { cells, width, height } = grid, n = cells.length, s = new Float32Array(n).fill(1), lo = st.minSize, R = rng(seed + 991);
  const lerp = t => lo + (1 - lo) * Math.min(1, Math.max(0, t));
  const mode = st.sizeMode;
  if (mode === 'random') for (let i = 0; i < n; i++) s[i] = lerp(R());
  else if (mode === 'gradient') {
    const a = st.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    const pr = cells.map(c => c.x * dx + c.y * dy), mn = Math.min(...pr), mx = Math.max(...pr);
    for (let i = 0; i < n; i++) s[i] = lerp((pr[i] - mn) / (mx - mn || 1));
  } else if (mode === 'radial') {
    const rmax = Math.hypot(width / 2, height / 2) || 1;
    for (let i = 0; i < n; i++) s[i] = lerp(1 - Math.hypot(cells[i].x - width / 2, cells[i].y - height / 2) / rmax);
  } else if (mode === 'noise') {
    const nz = makeNoise(seed + 77);
    for (let i = 0; i < n; i++) s[i] = lerp((nz(cells[i].x / (width || 1) * st.sizeNoise, cells[i].y / (width || 1) * st.sizeNoise, 2) - 0.25) / 0.5);
  } else if (mode === 'edge') {
    const d = new Int16Array(n).fill(-1), q = [];
    for (let i = 0; i < n; i++) if (mask[i] && grid.adj[i].length < (grid.hex ? 6 : 4) || mask[i] && grid.adj[i].some(j => !mask[j])) { d[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) for (const j of grid.adj[q[h]]) if (mask[j] && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); }
    for (let i = 0; i < n; i++) s[i] = lerp(Math.max(0, d[i]) / Math.max(1, st.edgeDepth));
  } else if (mode === 'image' && samplers.image) {
    for (let i = 0; i < n; i++) s[i] = lerp(samplers.image(width ? cells[i].x / width : 0.5, height ? cells[i].y / height : 0.5));
  }
  return s;
}

/* ---------- geometry ---------- */
/* every piece is drawn clockwise, so overlapping pieces in one path never cancel (nonzero fill) */
const circ = (x, y, r) => `M${f2(x - r)},${f2(y)}a${f2(r)},${f2(r)} 0 1,1 ${f2(2 * r)},0a${f2(r)},${f2(r)} 0 1,1 ${f2(-2 * r)},0z`;
function rsq(x, y, h, k) { // rounded square, half-size h, corner radius k·h
  const c = Math.min(h, h * k), s = h - c;
  if (c < 0.01) return `M${f2(x - h)},${f2(y - h)}h${f2(2 * h)}v${f2(2 * h)}h${f2(-2 * h)}z`;
  return `M${f2(x - s)},${f2(y - h)}h${f2(2 * s)}a${f2(c)},${f2(c)} 0 0 1 ${f2(c)},${f2(c)}v${f2(2 * s)}a${f2(c)},${f2(c)} 0 0 1 ${f2(-c)},${f2(c)}h${f2(-2 * s)}a${f2(c)},${f2(c)} 0 0 1 ${f2(-c)},${f2(-c)}v${f2(-2 * s)}a${f2(c)},${f2(c)} 0 0 1 ${f2(c)},${f2(-c)}z`;
}
/* rounded square of half-size h turned by th radians, drawn clockwise; corner radius = k·h */
function rsqR(x, y, h, k, th) {
  if (Math.abs(th) < 1e-4) return rsq(x, y, h, k);
  const c = Math.min(h, h * k), cs = Math.cos(th), sn = Math.sin(th), P = (u, v) => `${f2(x + u * cs - v * sn)},${f2(y + u * sn + v * cs)}`;
  const Q = [[-h, -h], [h, -h], [h, h], [-h, h]];
  if (c < 0.01) return 'M' + Q.map(([u, v]) => P(u, v)).join('L') + 'z';
  const step = (i, t) => { const [u, v] = Q[i % 4], [u2, v2] = Q[(i + 1) % 4]; return P(u + Math.sign(u2 - u) * t, v + Math.sign(v2 - v) * t); };
  let d = 'M' + step(0, c);
  for (let i = 0; i < 4; i++) d += 'L' + step(i, 2 * h - c) + `A${f2(c)},${f2(c)} 0 0 1 ` + step(i + 1, c);
  return d + 'z';
}
const poly = pts => {
  let area = 0; pts.forEach(([x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; area += x * y2 - x2 * y; });
  if (area < 0) pts = pts.slice().reverse();
  return 'M' + pts.map(([x, y]) => `${f2(x)},${f2(y)}`).join('L') + 'z';
};
/* diamond = a square of half-size r/√2 turned 45°, so its points sit r from the centre */
const shapeD = (kind, x, y, r, k, th = 0) => (kind === 'square' ? rsqR(x, y, r, k, th) : kind === 'diamond' ? rsqR(x, y, r * Math.SQRT1_2, k, th + Math.PI / 4) : circ(x, y, r));
const INNER = { circle: 1, square: 1, diamond: Math.SQRT1_2 }; // radius of the largest circle inside the outer shape
const EXTENT = { circle: 1, square: Math.SQRT2, diamond: 1 };   // how far a hole of radius r reaches

export function geometry(grid, mask, sizes, st) {
  if (st.fluid) return fluidGeometry(grid, mask, sizes, st);
  const { cells, p } = grid, n = cells.length, on = i => mask[i] === 1;
  const vo = st.vary !== 'hole', vh = st.vary !== 'dot', J = rng((st.seed || 1) + 777);
  /* per-tile turn and (only for loose tiles, so bridges stay true) a position jitter */
  const rot0 = (st.rotate || 0) * Math.PI / 180, rj = (st.rotateJitter || 0) * Math.PI / 180, jit = st.bridges ? 0 : (st.jitter || 0) * p;
  const TH = new Float32Array(n), JX = new Float32Array(n), JY = new Float32Array(n);
  for (let i = 0; i < n; i++) { TH[i] = rot0 + rj * (J() * 2 - 1); JX[i] = jit * (J() * 2 - 1); JY[i] = jit * (J() * 2 - 1); }
  const Ro = new Float32Array(n), Rh = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!on(i)) continue;
    Ro[i] = p * st.dotSize * (vo ? sizes[i] : 1);
    const want = st.hole === 'none' ? 0 : p * st.dotSize * st.holeSize * (vh ? sizes[i] : 1);
    Rh[i] = Math.min(want, Ro[i] * INNER[st.dot] * 0.94 / EXTENT[st.hole === 'none' ? 'circle' : st.hole]);
  }
  const outer = [], holes = [], bridges = [], fills = [], merge = [], perCell = [];
  /* a cell is buried when every face around it is filled and its dot fits inside them */
  const solid = st.bridges && st.fillGaps, full = grid.hex ? 6 : 4, inr = grid.hex ? p * SQ3 / 2 : p;
  const filledAt = new Uint8Array(n), faceOn = grid.faces.map(f => solid && f.every(on));
  grid.faces.forEach((f, k) => { if (faceOn[k]) f.forEach(i => filledAt[i]++); });
  const buried = i => filledAt[i] === full && Ro[i] * (st.dot === 'square' ? Math.SQRT2 : 1) < inr * 0.98;
  for (let i = 0; i < n; i++) {
    if (!on(i) || Ro[i] <= 0.05) continue;
    const x = cells[i].x + JX[i], y = cells[i].y + JY[i];
    const o = shapeD(st.dot, x, y, Ro[i], st.corner, TH[i]), h = Rh[i] > 0.05 ? shapeD(st.hole, x, y, Rh[i], st.holeCorner ?? st.corner, TH[i]) : '';
    outer.push(o); perCell.push([o, h]); if (h) holes.push(h);
    if (!buried(i)) merge.push(o);
  }
  if (st.bridges) for (const [a, b] of grid.pairs) {
    if (!on(a) || !on(b)) continue;
    const A = cells[a], B = cells[b], t = Math.min(Ro[a], Ro[b]) * st.bridgeWidth;
    if (t < 0.05) continue;
    const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy), nx = -dy / L * t, ny = dx / L * t;
    const d = poly([[A.x + nx, A.y + ny], [B.x + nx, B.y + ny], [B.x - nx, B.y - ny], [A.x - nx, A.y - ny]]);
    bridges.push(d);
    if (!(filledAt[a] === full && filledAt[b] === full)) merge.push(d);
  }
  if (solid) for (const strip of grid.strips) {
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const pts = run.flatMap(k => grid.faces[k].map(i => cells[i]));
      const top = Math.min(...pts.map(c => c.r)), T = pts.filter(c => c.r === top), B = pts.filter(c => c.r !== top);
      const ext = a => [a.reduce((m, c) => (c.x < m.x ? c : m)), a.reduce((m, c) => (c.x > m.x ? c : m))];
      const [tl, tr] = ext(T), [bl, br] = ext(B);
      merge.push(poly([[tl.x, tl.y], [tr.x, tr.y], [br.x, br.y], [bl.x, bl.y]].filter((q, j, arr) => j === 0 || q[0] !== arr[j - 1][0] || q[1] !== arr[j - 1][1])));
      run = [];
    };
    for (const k of strip) { if (faceOn[k]) { run.push(k); fills.push(poly(grid.faces[k].map(i => [cells[i].x, cells[i].y]))); } else flush(); }
    flush();
  }
  return { outer, bridges, fills, holes, merge, perCell, count: outer.length };
}

/* ---------- union (chunked so the page never freezes) ---------- */
export async function unite(geo, signal) {
  const parts = geo.merge.map(d => new P.CompoundPath(d));
  if (!parts.length) return '';
  let layer = parts, t = performance.now();
  while (layer.length > 1) {
    const nx = [];
    for (let i = 0; i < layer.length; i += 2) {
      nx.push(i + 1 < layer.length ? layer[i].unite(layer[i + 1]) : layer[i]);
      if (performance.now() - t > 12) { await new Promise(r => setTimeout(r, 0)); t = performance.now(); if (signal?.aborted) return null; }
    }
    layer = nx;
  }
  return layer[0].getPathData(null, 2);
}

/* ---------- backdrop: a grainy second colour behind the dots ----------
 * Smooth noise (optionally pushed toward one side by a gradient) plus per-grain randomness,
 * sampled on a fine grid and written as one path of horizontal runs: vector, so it pastes
 * into Figma as a single shape. Coordinates are canvas pixels (0..W, 0..H). */
export function backdrop(W, H, o, seed) {
  const g = Math.max(1, o.grain), cols = Math.ceil(W / g), rows = Math.ceil(H / g), nz = makeNoise(seed + 313), R = rng(seed + 919);
  const a = o.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), asp = W / Math.max(1, H);
  const proj = (u, v) => ((u - 0.5) * dx + (v - 0.5) * dy) / (Math.abs(dx) * 0.5 + Math.abs(dy) * 0.5 || 1) * 0.5 + 0.5;
  const cut = 1 - o.coverage;
  let d = '';
  for (let r = 0; r < rows; r++) {
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      let on = false;
      if (c < cols) {
        const u = (c + 0.5) / cols, v = (r + 0.5) / rows;
        const val = (1 - o.gradient) * nz(u * o.scale * Math.max(1, asp), v * o.scale, 3) + o.gradient * (1 - proj(u, v)) + o.roughness * (R() - 0.5) * 0.6;
        on = val > cut;
      }
      if (on && start < 0) start = c;
      if (!on && start >= 0) { d += `M${start * g},${r * g}h${(c - start) * g}v${g}h${-(c - start) * g}z`; start = -1; }
    }
  }
  return d;
}

/* ---------- fluid geometry ----------
 * Dots leave the grid: every lit cell offers one shaken position, and positions are accepted in
 * random order as long as they keep `spacing` from the ones already placed. Neighbours are then
 * joined by necks with concave sides tangent to both dots, like the Fluid nodes tool. */
export function fluidGeometry(grid, mask, sizes, st) {
  const { cells, p, adj } = grid, n = cells.length, gap = st.spacing * p, forced = st.forced || {}, J = rng((st.seed || 1) + 777);
  const cand = [];
  for (let i = 0; i < n; i++) {
    const a = J(), b = J(), pr = J(); // drawn for every cell, so painting one never moves the others
    if (!mask[i]) continue;
    const hand = forced[i] === 1, k = p * (hand ? 0.35 : 1);
    cand.push({ i, x: cells[i].x + (a - 0.5) * k, y: cells[i].y + (b - 0.5) * k, o: hand ? pr - 1 : pr });
  }
  cand.sort((a, b) => a.o - b.o);
  const reach = gap * 1.75, cell = reach, hash = new Map(), pts = [], hk = (a, b) => a * 100003 + b;
  const near = (x, y) => { const out = [], cx = Math.floor(x / cell), cy = Math.floor(y / cell); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = hash.get(hk(cx + a, cy + b)); if (l) for (const k of l) out.push(k); } return out; };
  for (const c of cand) {
    if (near(c.x, c.y).some(k => Math.hypot(pts[k].x - c.x, pts[k].y - c.y) < gap)) continue;
    const key = hk(Math.floor(c.x / cell), Math.floor(c.y / cell));
    if (!hash.has(key)) hash.set(key, []);
    hash.get(key).push(pts.length); pts.push({ i: c.i, x: c.x, y: c.y, r: Math.max(0.5, gap * 0.5 * st.dotSize * sizes[c.i]) });
  }
  /* possible links: neighbours with no third dot between them (so necks never cross), staying inside the pattern */
  const links = [], R = rng((st.seed || 1) + 1313);
  pts.forEach((A, a) => {
    const nb = near(A.x, A.y);
    for (const b of nb) {
      if (b <= a) continue;
      const B = pts[b], d = Math.hypot(B.x - A.x, B.y - A.y); if (d > reach) continue;
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      if (nb.some(k => k !== a && k !== b && Math.hypot(pts[k].x - mx, pts[k].y - my) < d / 2)) continue;
      /* patterns with a definite outline (letters, shapes, rings…) never bridge their own gaps */
      const lit = t => { const m = grid.nearest(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t); return m >= 0 && (mask[m] || (!st.tightLinks && adj[m].some(j => mask[j]))); };
      if (![0.3, 0.5, 0.7].every(lit)) continue;
      links.push({ a, b, d, o: R(), tree: false });
    }
  });
  /* the shortest links that hold everything together come first; extra ones only close loops.
   * Links 0 = loose dots, 0.5 = every cluster joined as one branch, 1 = full mesh */
  const up = pts.map((_, i) => i), find = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  links.sort((x, y) => x.d - y.d);
  for (const l of links) { const x = find(l.a), y = find(l.b); if (x !== y) { up[x] = y; l.tree = true; } }
  links.sort((x, y) => (y.tree - x.tree) || x.o - y.o);
  const trees = links.filter(l => l.tree).length, k = st.links * 2;
  const used = links.slice(0, Math.round(k <= 1 ? trees * k : trees + (links.length - trees) * (k - 1)));
  const outer = [], holes = [], bridges = [], merge = [], perCell = [];
  for (const q of pts) {
    const o = circ(q.x, q.y, q.r), rh = q.r * Math.min(0.94, st.hole === 'none' ? 0 : st.holeSize), h = rh > 0.05 ? circ(q.x, q.y, rh) : '';
    outer.push(o); merge.push(o); perCell.push([o, h]); if (h) holes.push(h);
  }
  for (const l of used) { const d = neckPath(pts[l.a], pts[l.b], st.neck); if (d) { bridges.push(d); merge.push(d); } }
  return { outer, bridges, fills: [], holes, merge, perCell, count: outer.length, pts };
}
/* waist between two circles: both sides are arcs tangent to each circle, narrowing to neck × the smaller radius */
function neckPath(A, B, neck) {
  const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy), ra = A.r, rb = B.r, w = neck * Math.min(ra, rb);
  if (d < 1e-6 || d <= Math.abs(ra - rb)) return '';
  const along = f => ((ra + f) ** 2 - (rb + f) ** 2 + d * d) / (2 * d), side = f => Math.sqrt(Math.max(0, (ra + f) ** 2 - along(f) ** 2));
  let lo = Math.max(0.01, (d - ra - rb) / 2), hi = d * 8;
  for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (side(m) - m < w) lo = m; else hi = m; }
  const f = hi, al = along(f), sd = side(f), ux = dx / d, uy = dy / d;
  const at = sg => { const c = [A.x + ux * al - uy * sd * sg, A.y + uy * al + ux * sd * sg], on = (Q, r) => [Q.x + (c[0] - Q.x) * r / (r + f), Q.y + (c[1] - Q.y) * r / (r + f)]; return { c, a: on(A, ra), b: on(B, rb) }; };
  const T = at(-1), U = at(1), pt = q => `${f2(q[0])},${f2(q[1])}`; // T is left of A→B on screen, so T.a→T.b→U.b→U.a runs clockwise
  const arc = (P0, Q, c) => `A${f2(f)},${f2(f)} 0 0 ${(P0[0] - c[0]) * (Q[1] - c[1]) - (P0[1] - c[1]) * (Q[0] - c[0]) > 0 ? 1 : 0} ${pt(Q)}`;
  return `M${pt(T.a)}${arc(T.a, T.b, T.c)}L${pt(U.b)}${arc(U.b, U.a, U.c)}z`;
}
