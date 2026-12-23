/* Fluid nodes geometry engine.
 * Nodes are rounded boxes, links are plain rectangles. Everything in a connected
 * group is unioned with paper.js, then every sharp corner of the outline is rounded:
 * concave corners get the fillet radius, convex ones (elbows) get the elbow radius.
 * The result is one clean path per group, ready to paste into Figma. */
import paper from 'paper/dist/paper-core';
import { svgPaint } from './colour';

const P = paper;
P.setup(new P.Size(1, 1));
P.settings.insertItems = false;

let S = {};
export const setSettings = s => { S = s; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- measuring ---------- */
const ctx = document.createElement('canvas').getContext('2d');
let capH = 30;
const fontStr = () => `${S.weight} ${S.size}px "${S.font}", Inter, Helvetica, Arial, sans-serif`;
export const label = t => (S.upper ? String(t).toUpperCase() : String(t));
export function metrics() {
  ctx.font = fontStr(); ctx.letterSpacing = '0px';
  capH = ctx.measureText('H').actualBoundingBoxAscent || S.size * 0.72;
  return capH;
}
function tw(t) { ctx.font = fontStr(); ctx.letterSpacing = S.track + 'px'; return Math.max(0, ctx.measureText(label(t) || ' ').width - S.track); }
/* Shapes mode: no text. Every node is a plain block; its width varies by a stable
 * per-node random factor (hash of its id token + the shuffle seed), so layouts stay put. */
const shapes = () => S.mode === 'shapes';
function hash01(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; }
export const hOf = () => (shapes() ? S.shapeH : capH + 2 * S.padY);
const wOf = t => (shapes() ? Math.max(4, S.shapeW * (1 + (S.shapeVary || 0) * (hash01(t + ':' + (S.seed || 0)) * 2 - 1))) : tw(t) + 2 * S.padX);
const rOf = h => (S.pill ? h / 2 : Math.min(S.radius, h / 2));
/* n.w / n.h / n.r are per-node overrides set in the inspector or by the resize handle */
export function box(n) {
  const t = shapes() ? 0 : tw(n.text), w = n.w ?? wOf(n.text), h = n.h ?? hOf();
  const r = Math.min(n.r ?? rOf(h), w / 2, h / 2);
  return { x0: n.x - w / 2, x1: n.x + w / 2, y0: n.y - h / 2, y1: n.y + h / 2, w, h, r, cx: n.x, cy: n.y, tw: t };
}

/* ---------- links ---------- */
const rect = (x0, y0, x1, y1) => new P.Path.Rectangle(new P.Rectangle(new P.Point(Math.min(x0, x1), Math.min(y0, y1)), new P.Point(Math.max(x0, x1), Math.max(y0, y1))));
const rrect = b => new P.Path.Rectangle({ rectangle: new P.Rectangle(b.x0, b.y0, b.w, b.h), radius: new P.Size(b.r, b.r) });
export function routeOf(e, A, B) {
  if (e.route && e.route !== 'auto') return e.route;
  const ox = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0), oy = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
  const vs = A.y1 <= B.y0 || B.y1 <= A.y0, hs = A.x1 <= B.x0 || B.x1 <= A.x0;
  if (vs && ox >= S.neck + 4) return 'v';
  if (hs && oy >= S.neck + 4) return 'h';
  if (vs) return 'vh';
  if (hs) return 'hv';
  return 'none';
}
function lane(A, B, ax, nw) {
  const [a0, a1, b0, b1] = ax === 'x' ? [A.x0, A.x1, B.x0, B.x1] : [A.y0, A.y1, B.y0, B.y1];
  const ia = (ax === 'x' ? A.r : 0) + S.fillet * 0.6 + nw / 2, ib = (ax === 'x' ? B.r : 0) + S.fillet * 0.6 + nw / 2;
  const lo = Math.max(a0 + ia, b0 + ib), hi = Math.min(a1 - ia, b1 - ib);
  return lo <= hi ? (lo + hi) / 2 : (Math.max(a0, b0) + Math.min(a1, b1)) / 2;
}
/* A link is one or two plain bars (or a swept curve). Returns the pieces plus where its
 * draggable lane sits: axis 'x' = a vertical bar at x = at, 'y' = a horizontal bar at y = at,
 * 'bend' = how far a curve bows sideways. Per-link width: e.w, else the global neck width. */
function pieces(e, A, B) {
  const nw = e.w ?? S.neck, h = nw / 2, r = routeOf(e, A, B), has = e.ax != null && e.ax !== '';
  if (r === 'v') { const x = has ? +e.ax : lane(A, B, 'x', nw); return { r, axis: 'x', at: x, ps: [rect(x - h, A.cy, x + h, B.cy)] }; }
  if (r === 'h') { const y = has ? +e.ax : lane(A, B, 'y', nw); return { r, axis: 'y', at: y, ps: [rect(A.cx, y - h, B.cx, y + h)] }; }
  if (r === 'vh') {
    const right = B.cx >= A.cx, ins = A.r + S.fillet + h;
    const x = has ? +e.ax : (A.x1 - ins > A.x0 + ins ? (right ? A.x1 - ins : A.x0 + ins) : A.cx);
    const y = B.cy, dy = Math.sign(y - A.cy) || 1, sx = Math.sign(B.cx - x) || 1;
    return { r, axis: 'x', at: x, ps: [rect(x - h, A.cy, x + h, y + dy * h), rect(x - sx * h, y - h, B.cx, y + h)] };
  }
  if (r === 'hv') {
    const down = B.cy >= A.cy, ins = A.r + S.fillet + h;
    const y = has ? +e.ax : (A.y1 - ins > A.y0 + ins ? (down ? A.y1 - ins : A.y0 + ins) : A.cy);
    const x = B.cx, dx = Math.sign(x - A.cx) || 1, sy = Math.sign(B.cy - y) || 1;
    return { r, axis: 'y', at: y, ps: [rect(A.cx, y - h, x + dx * h, y + h), rect(x - h, y - sy * h, x + h, B.cy)] };
  }
  if (r === 'line') {
    const a = new P.Point(A.cx, A.cy), b = new P.Point(B.cx, B.cy), d = b.subtract(a);
    if (d.length < 1) return { r, ps: [] };
    const nn = new P.Point(-d.y, d.x).normalize(h);
    return { r, ps: [new P.Path({ segments: [a.add(nn), b.add(nn), b.subtract(nn), a.subtract(nn)], closed: true })] };
  }
  if (r === 'curve') {
    /* an S-bend leaving each node along the main axis; e.bend bows it sideways */
    const ax = A.cx, ay = A.cy, bx = B.cx, by = B.cy, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    if (L < 1) return { r, ps: [] };
    const vert = Math.abs(dy) >= Math.abs(dx), bend = +e.bend || 0, px = -dy / L * bend, py = dx / L * bend;
    const c1 = vert ? [ax + px, ay + dy / 2 + py] : [ax + dx / 2 + px, ay + py], c2 = vert ? [bx + px, by - dy / 2 + py] : [bx - dx / 2 + px, by + py];
    const N = 96, L1 = [], L2 = [];
    for (let k = 0; k <= N; k++) {
      const t = k / N, u = 1 - t;
      const x = u * u * u * ax + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * bx;
      const y = u * u * u * ay + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * by;
      const tx = 3 * u * u * (c1[0] - ax) + 6 * u * t * (c2[0] - c1[0]) + 3 * t * t * (bx - c2[0]);
      const ty = 3 * u * u * (c1[1] - ay) + 6 * u * t * (c2[1] - c1[1]) + 3 * t * t * (by - c2[1]);
      const tl = Math.hypot(tx, ty) || 1, nx = -ty / tl * h, ny = tx / tl * h;
      L1.push(new P.Point(x + nx, y + ny)); L2.push(new P.Point(x - nx, y - ny));
    }
    const path = new P.Path({ segments: L1.concat(L2.reverse()), closed: true });
    return { r, axis: 'bend', at: bend, dir: [-dy / L, dx / L], ps: [path] };
  }
  return { r, ps: [] };
}

/* ---------- corner rounding ---------- */
function roundPath(src, mRight) {
  const sg = src.segments.map(s => ({ p: s.point.clone(), i: s.handleIn.clone(), o: s.handleOut.clone() }));
  const clean = [];
  sg.forEach((s, k) => { const nx = sg[(k + 1) % sg.length]; if (k < sg.length - 1 && s.p.getDistance(nx.p) < 0.05) nx.i = s.i; else clean.push(s); });
  if (clean.length < 3) return src;
  let p = new P.Path({ segments: clean.map(s => new P.Segment(s.p, s.i, s.o)), closed: true });
  p.divideAt(p.curves[0].length / 2);
  const ss = p.segments.map(s => new P.Segment(s.point, s.handleIn, s.handleOut));
  p = new P.Path({ segments: ss.slice(1).concat(ss.slice(0, 1)), closed: true });
  const n = p.segments.length, cs = p.curves, info = [], off = [0];
  for (let k = 1; k < n; k++) off[k] = off[k - 1] + cs[k - 1].length;
  for (let k = 0; k < n; k++) {
    const tI = cs[(k - 1 + n) % n].getTangentAtTime(1), tO = cs[k].getTangentAtTime(0);
    const ok = tI && tO && tI.length > 0 && tO.length > 0, ang = ok ? tI.getDirectedAngle(tO) : 0;
    info.push({ ang, sharp: ok && Math.abs(ang) > 2.5 && k > 0 });
  }
  const corners = [];
  for (let k = 1; k < n; k++) {
    const c = info[k]; if (!c.sharp) continue;
    const r = (c.ang > 0) === mRight ? S.fillet + S.neck : S.fillet;
    const th = Math.abs(c.ang) * Math.PI / 180; if (r <= 0.01 || th > Math.PI - 0.02) continue;
    const li = cs[k - 1].length * (info[k - 1].sharp ? 0.5 : 0.98), lo = cs[k].length * (info[(k + 1) % n].sharp ? 0.5 : 0.98);
    const d = Math.min(r * Math.tan(th / 2), li, lo); if (d < 0.05) continue;
    corners.push({ off: off[k], d, th });
  }
  for (const c of corners.reverse()) {
    const o1 = c.off - c.d, o2 = c.off + c.d, tA = p.getTangentAt(o1), tB = p.getTangentAt(o2);
    const sB = p.divideAt(o2), sA = p.divideAt(o1); if (!sA || !sB || !tA || !tB) continue;
    p.removeSegment(sA.index + 1);
    const k = 4 / 3 * Math.tan(c.th / 4) * (c.d / Math.tan(c.th / 2));
    sA.handleOut = tA.multiply(k); sB.handleIn = tB.multiply(-k);
  }
  return p;
}
function roundItem(u) {
  if (u instanceof P.CompoundPath) {
    const kids = u.children.slice(); if (!kids.length) return u;
    const ref = kids.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a));
    return new P.CompoundPath({ children: kids.map(c => roundPath(c, ref.clockwise)) });
  }
  return roundPath(u, u.clockwise);
}

/* ---------- build ---------- */
export function build(G) {
  metrics();
  const boxes = new Map(G.nodes.map(n => [n.id, box(n)])), par = {};
  const find = x => (par[x] === undefined || par[x] === x ? x : (par[x] = find(par[x])));
  G.edges.forEach(e => { if (boxes.has(e.a) && boxes.has(e.b)) par[find(e.a)] = find(e.b); });
  const groups = new Map(), edgeGeo = [];
  const push = (k, ps) => { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(...ps); };
  G.nodes.forEach(n => push(find(n.id), [rrect(boxes.get(n.id))]));
  G.edges.forEach((e, i) => {
    const A = boxes.get(e.a), B = boxes.get(e.b); if (!A || !B) return;
    const pc = pieces(e, A, B), ps = pc.ps;
    edgeGeo.push({ i, d: ps.map(p => p.pathData).join(' '), r: pc.r, axis: pc.axis, at: pc.at, dir: pc.dir }); push(find(e.a), ps);
  });
  const comps = [];
  for (const [root, ps] of groups) {
    let u = ps[0]; for (let k = 1; k < ps.length; k++) u = u.unite(ps[k]);
    u = roundItem(u);
    const tint = G.nodes.find(n => find(n.id) === root && n.fill);
    comps.push({ item: u, d: u.getPathData(null, 2), fill: tint ? tint.fill : null });
  }
  return { boxes, comps, edgeGeo, capH };
}
export function bounds(g) {
  let b = null;
  g.comps.forEach(c => { const r = c.item.bounds; b = b ? b.unite(r) : r; });
  return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : { x: 0, y: 0, width: 100, height: 100 };
}

/* ---------- generators ---------- */
let uid = 1;
export const syncUid = nodes => { uid = 1 + Math.max(0, ...nodes.map(n => +String(n.id).slice(1) || 0)); };
export const mk = (text, x, y) => ({ id: 'n' + (uid++), text, x, y });
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* Each generator reads only its own layout values from S.L (see LAYOUTS in App.jsx). */
const GEN = {
  cascade(L, R, o) {
    const h = hOf(), r = rOf(h), nodes = [], edges = []; let sign = 1;
    L.forEach((t, i) => {
      const w = wOf(t); let x = 0; const y = i * (h + o.gap);
      if (i) {
        const p = nodes[i - 1], max = Math.max(0, (p._w + w) / 2 - (2 * r + 1.2 * S.fillet + S.neck));
        x = p.x + sign * Math.min(max, o.stagger * (0.7 + 0.3 * R())); if (R() > 0.2) sign = -sign;
      }
      const n = mk(t, x, y); n._w = w; nodes.push(n); if (i) edges.push({ a: nodes[i - 1].id, b: n.id, route: 'auto' });
    });
    return { nodes, edges };
  },
  quote(L, R, o) {
    const h = hOf(), r = rOf(h), hg = o.hgap, nodes = [], edges = [];
    const minOv = 2 * r + 1.2 * S.fillet + S.neck;
    let y = 0, prev = null, started = false;
    for (const raw of L) {
      const t = raw.trim();
      if (!t) { if (started) { prev = null; y += h * 0.9; } continue; }
      if (started) y += h + o.gap; started = true;
      if (t[0] === '+' && prev) {
        const txt = t.slice(1).trim() || '·', w = wOf(txt), ins = r + S.fillet + S.neck / 2;
        if (prev._trunk == null) prev._trunk = prev._x0 + clamp(prev._w * (0.3 + 0.4 * R()), ins, Math.max(ins, prev._w - ins));
        const x0 = Math.max(prev._x0 + prev._w, prev._trunk + S.neck) + hg * (1 + R() * o.drift);
        const n = mk(txt, x0 + w / 2, y); nodes.push(n);
        edges.push({ a: prev.id, b: n.id, route: 'vh', ax: prev._trunk }); continue;
      }
      const parts = t.split(/\s+(?:--|—|–)\s+/), ws = parts.map(wOf), ci = Math.floor(R() * parts.length);
      let x0c;
      if (!prev) x0c = 0;
      else if (prev._trunk != null) { const ins = r + S.fillet + S.neck / 2; x0c = prev._trunk - clamp(ws[ci] * (0.2 + 0.6 * R()), ins, Math.max(ins, ws[ci] - ins)); }
      else { x0c = prev._x0 + (R() - 0.45) * prev._w * o.drift - prev._x0 * 0.12; x0c = clamp(x0c, prev._x0 - ws[ci] + minOv, prev._x0 + prev._w - minOv); }
      const xs = []; xs[ci] = x0c;
      for (let k = ci + 1; k < parts.length; k++) xs[k] = xs[k - 1] + ws[k - 1] + hg;
      for (let k = ci - 1; k >= 0; k--) xs[k] = xs[k + 1] - hg - ws[k];
      const row = parts.map((p, k) => { const n = mk(p, xs[k] + ws[k] / 2, y); n._x0 = xs[k]; n._w = ws[k]; nodes.push(n); return n; });
      row.forEach((n, k) => { if (k) edges.push({ a: row[k - 1].id, b: n.id, route: 'h' }); });
      if (prev) edges.push(prev._trunk != null ? { a: prev.id, b: row[ci].id, route: 'v', ax: prev._trunk } : { a: prev.id, b: row[ci].id, route: 'auto' });
      prev = row[Math.floor(R() * row.length)];
    }
    return { nodes, edges };
  },
  chain(L, R, o) {
    const h = hOf(), nodes = [], edges = [], per = Math.max(1, Math.round(o.perRow)); let dir = 1, y = 0;
    L.forEach((t, i) => {
      const w = wOf(t), p = nodes[i - 1]; let x = 0;
      if (i && i % per === 0) { y += h + o.gap; dir = -dir; x = p.x + dir * (w - p._w) / 2; }
      else if (i) x = p.x + dir * (p._w / 2 + o.hgap + w / 2);
      const n = mk(t, x, y); n._w = w; nodes.push(n); if (i) edges.push({ a: p.id, b: n.id, route: 'auto' });
    });
    return { nodes, edges };
  },
  tree(L, R, o) {
    const h = hOf(), r = rOf(h), t0 = r + S.fillet + S.neck / 2 + 2, ind = t0 + S.neck / 2 + S.fillet + o.indent;
    const nodes = [], edges = [], stack = []; let y = 0;
    L.forEach(raw => {
      if (!raw.trim()) return;
      const dep = Math.floor(raw.replace(/\t/g, '  ').match(/^ */)[0].length / 2), t = raw.trim(), w = wOf(t);
      while (stack.length > dep) stack.pop();
      const d = stack.length, x0 = d * ind, n = mk(t, x0 + w / 2, y); n._x0 = x0; nodes.push(n);
      const p = stack[d - 1]; if (p) edges.push({ a: p.id, b: n.id, route: 'vh', ax: p._x0 + t0 });
      stack.push(n); y += h + o.gap;
    });
    return { nodes, edges };
  },
  radial(L, R, o) {
    const h = hOf(), [c, ...rest] = L, cw = wOf(c || ''), mw = Math.max(60, ...rest.map(wOf));
    const nodes = [mk(c, 0, 0)], edges = [], k = rest.length;
    const rx = cw / 2 + mw / 2 + o.spreadX, ry = h + o.spreadY;
    rest.forEach((t, i) => {
      const a = -Math.PI / 2 + (i + (o.rotate || 0) / 360 * k) * 2 * Math.PI / k, n = mk(t, Math.cos(a) * rx, Math.sin(a) * ry);
      nodes.push(n); edges.push({ a: nodes[0].id, b: n.id, route: 'line' });
    });
    return { nodes, edges };
  },
  grid(L, R, o) {
    const h = hOf(), cols = Math.max(1, Math.round(o.cols)), mw = Math.max(...L.map(wOf));
    const cw = mw + o.hgap, chh = h + o.gap;
    const nodes = L.map((t, i) => mk(t, (i % cols) * cw, Math.floor(i / cols) * chh)), edges = [];
    nodes.forEach((n, i) => {
      const c = i % cols, rI = Math.floor(i / cols);
      if (c < cols - 1 && nodes[i + 1] && (rI === 0 || R() < o.links)) edges.push({ a: n.id, b: nodes[i + 1].id, route: 'h' });
      if (nodes[i + cols] && (c === 0 || R() < o.links)) edges.push({ a: n.id, b: nodes[i + cols].id, route: 'v' });
    });
    return { nodes, edges };
  },
  free(L, R, o) {
    const h = hOf(), nodes = L.map((t, i) => mk(t, i * 40, i * (h + o.gap))), edges = [];
    nodes.forEach((n, i) => { if (i) edges.push({ a: nodes[i - 1].id, b: n.id, route: 'auto' }); });
    return { nodes, edges };
  },
};
/* Shapes mode has no text to type, so the structure each layout needs is made up here:
 * plain lines for most layouts, random indentation for Tree, rows/branches/groups for Quote. */
export function shapesText(pattern, count, seed) {
  const R = rng(seed * 31 + 7), n = Math.max(1, Math.round(count)), tok = i => 's' + i, out = [];
  if (pattern === 'tree') { let d = 0; for (let i = 0; i < n; i++) { if (i) d = clamp(d + (R() < 0.45 ? 1 : R() < 0.5 ? 0 : -1 - Math.floor(R() * 2)), 0, 3); out.push('  '.repeat(d) + tok(i)); } return out.join('\n'); }
  if (pattern === 'quote') {
    for (let i = 0; i < n;) {
      const roll = R();
      if (i && roll < 0.22) { out.push('+ ' + tok(i++)); continue; }
      if (i && roll < 0.42 && i < n - 1) { out.push(tok(i) + ' -- ' + tok(i + 1)); i += 2; continue; }
      if (i > 2 && roll < 0.47) out.push('');
      out.push(tok(i++));
    }
    return out.join('\n');
  }
  for (let i = 0; i < n; i++) out.push(tok(i));
  return out.join('\n');
}
export function generate(pattern, text, seed) {
  metrics();
  let L = text.split('\n');
  if (pattern !== 'quote' && pattern !== 'tree') L = L.map(s => s.trim()).filter(Boolean);
  if (!L.join('').trim()) L = ['Node'];
  const g = GEN[pattern](L, rng(seed), S.L || {});
  g.nodes.forEach(n => { for (const k in n) if (k[0] === '_') delete n[k]; });
  g.edges.forEach(e => { if (e.ax != null) e.ax = Math.round(e.ax * 100) / 100; });
  return { nodes: g.nodes, edges: g.edges, dirty: false };
}

/* ---------- export ---------- */
export function paint(c) {
  const fill = S.style === 'outline' ? 'none' : (c.fill || S.fill);
  return S.style === 'fill' ? { fill } : { fill, stroke: S.line, strokeWidth: S.stroke, strokeLinejoin: 'round' };
}
export const inkOf = n => n.ink || (S.style === 'outline' && !n.fill ? S.line : S.text);
export const textPos = (b, cap) => ({ x: +(b.cx - b.tw / 2).toFixed(2), y: +(b.cy + cap / 2).toFixed(2) });
export function exportSVG(G) {
  const g = build(G), b = bounds(g), m = Math.round(Math.max(40, S.size * 0.8) + (S.style === 'fill' ? 0 : S.stroke));
  const x0 = Math.floor(b.x - m), y0 = Math.floor(b.y - m), W = Math.ceil(b.width + 2 * m), H = Math.ceil(b.height + 2 * m);
  const attrs = c => { const p = paint(c); return svgPaint('fill', p.fill) + (p.stroke ? ` ${svgPaint('stroke', p.stroke)} stroke-width="${p.strokeWidth}" stroke-linejoin="round"` : ''); };
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">`, `<g id="Fluid nodes">`];
  if (S.showBg) o.push(`<rect id="Background" width="${W}" height="${H}" ${svgPaint('fill', S.bg)}/>`);
  const items = g.comps.map(c => { const it = c.item.clone(); it.translate(new P.Point(-x0, -y0)); return { c, d: it.getPathData(null, 2) }; });
  if (S.split || items.length === 1) items.forEach(({ c, d }, i) => o.push(`<path id="Shape ${i + 1}" fill-rule="evenodd" d="${d}" ${attrs(c)}/>`));
  else o.push(`<path id="Shape" fill-rule="evenodd" d="${items.map(x => x.d).join(' ')}" ${attrs({})}/>`);
  if (S.withText && !shapes()) {
    o.push(`<g id="Text">`);
    G.nodes.forEach(n => {
      const p = textPos(g.boxes.get(n.id), g.capH);
      o.push(`<text x="${+(p.x - x0).toFixed(2)}" y="${+(p.y - y0).toFixed(2)}" font-family="${esc(S.font)}" font-size="${S.size}" font-weight="${S.weight}" letter-spacing="${S.track}" ${svgPaint('fill', inkOf(n))} style="white-space:pre">${esc(label(n.text))}</text>`);
    });
    o.push(`</g>`);
  }
  o.push(`</g>`, `</svg>`);
  return o.join('\n');
}
