/* Exact outline of free-moving drops of any size, as tangent arcs only (no raster, no booleans).
 *
 * Picture a ball of radius `rho` rolling round the outside of all the drops. Wherever it cannot reach
 * fills with liquid. Two drops that come close grow tips, touch, bridge and become one; moving apart
 * the bridge thins, snaps and is pulled back in. The shape depends only on where the drops are, so it
 * never jumps between frames. `eps` rounds the tips and is half the thinnest neck.
 *
 * The ball's centre travels on the drops grown by rho. Corners of that path are where it touches two
 * drops at once, and each corner becomes a fillet. We work eps inside the final edge, cut the pieces
 * against each other there, then step back out, which turns every leftover corner into a round cap. */
const TAU = Math.PI * 2, mod = a => ((a % TAU) + TAU) % TAU, f2 = v => Math.round(v * 100) / 100;

/* overlapping drops share their volume: the joined drop is as big as the two together */
export function share(b) {
  const add = new Float64Array(b.length);
  near(b, 0, (i, j, d) => {
    const p = b[i].r, q = b[j].r, m = Math.min(p, q); let L;
    if (d <= Math.abs(p - q)) L = m * m;
    else {
      const u = Math.acos((d * d + p * p - q * q) / (2 * d * p)), v = Math.acos((d * d + q * q - p * p) / (2 * d * q));
      L = (p * p * (u - Math.sin(2 * u) / 2) + q * q * (v - Math.sin(2 * v) / 2)) / Math.PI;
    }
    L *= .5 + .5 * L / (m * m); add[i] += L; add[j] += L;
  });
  return b.map((o, i) => ({ x: o.x, y: o.y, r: Math.sqrt(o.r * o.r + add[i]) }));
}

/* every pair closer than the sum of radii + pad */
function near(b, pad, f) {
  const o = b.map((_, i) => i).sort((i, j) => b[i].x - b[j].x); let big = 0; for (const q of b) big = Math.max(big, q.r);
  for (let s = 0; s < o.length; s++) for (let t = s + 1; t < o.length; t++) {
    const i = o[s], j = o[t], dx = b[j].x - b[i].x; if (dx > b[i].r + big + pad) break;
    const d = Math.hypot(dx, b[j].y - b[i].y); if (d < b[i].r + b[j].r + pad) f(i, j, d);
  }
}

/* leave out drops too small to round, and drops swallowed whole by another (within .02 px) */
function visible(drops, eps) {
  const l = drops.filter(o => o.r > eps * 1.2).sort((p, q) => q.r - p.r), gone = new Set();
  near(l, 0, (i, j, d) => { const a = Math.min(i, j), z = Math.max(i, j); if (d + l[z].r <= l[a].r + .02 && !gone.has(a)) gone.add(z); });
  return gone.size ? l.filter((_, i) => !gone.has(i)) : l;
}

export function fieldOutline(drops, rho, eps) {
  const b = visible(drops, eps), hits = b.map(() => []), V = [], on = b.map(() => []);
  near(b, 2 * rho, (i, j, d) => { hits[i].push(j); hits[j].push(i); });
  const inside = (x, y, i, j) => hits[i].some(k => k !== j && Math.hypot(b[k].x - x, b[k].y - y) < b[k].r + rho - 1e-7);
  /* 1. corners of the grown shape */
  hits.forEach((l, i) => { for (const j of l) {
    if (j < i) continue;
    const A = b[i], B = b[j], p = A.r + rho, q = B.r + rho, dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
    if (d <= Math.abs(p - q) || d < 1e-9) continue;
    const m = (d * d + p * p - q * q) / (2 * d), h = Math.sqrt(Math.max(0, p * p - m * m)), ux = dx / d, uy = dy / d;
    for (const s of [1, -1]) {
      const x = A.x + ux * m - uy * h * s, y = A.y + uy * m + ux * h * s;
      if (inside(x, y, i, j)) continue;
      /* going round with the angle growing: s=1 is where circle j hands over to i … */
      const v = { x, y, from: s === 1 ? j : i, to: s === 1 ? i : j }; V.push(v);
      on[i].push({ a: mod(Math.atan2(y - A.y, x - A.x)), v }); on[j].push({ a: mod(Math.atan2(y - B.y, x - B.x)), v });
    }
  } });
  /* 2. exposed stretches of each grown drop, linked into loops */
  let D = ''; const arcs = [];
  b.forEach((o, i) => {
    const l = on[i];
    if (!l.length) {
      const covered = hits[i].some(k => { const d = Math.hypot(b[k].x - o.x, b[k].y - o.y); return d + o.r < b[k].r || (d + o.r === b[k].r && k < i); }) || inside(o.x + o.r + rho, o.y, i, -1);
      if (!covered) { const R = f2(o.r), y = f2(o.y), x0 = f2(o.x - o.r), x1 = f2(o.x + o.r); D += `M${x0} ${y}A${R} ${R} 0 0 1 ${x1} ${y}A${R} ${R} 0 0 1 ${x0} ${y}Z`; }
      return;
    }
    l.sort((p, q) => p.a - q.a);
    l.forEach((s, n) => { if (s.v.to !== i) return; const e = l[(n + 1) % l.length]; if (e.v.from !== i) return; const a = { i, a0: s.a, span: mod(e.a - s.a) || TAU, end: e.v }; s.v.next = a; arcs.push(a); });
  });
  /* 3. a gap closed in on all sides shrinks to nothing instead of popping shut */
  for (const a0 of arcs) {
    if (a0.rho !== undefined) continue;
    const loop = []; let a = a0, area = 0;
    while (a && a.rho === undefined && !loop.includes(a)) {
      loop.push(a); const o = b[a.i], R = o.r + rho, e = a.a0 + a.span;
      area += .5 * (R * R * a.span + R * (o.x * (Math.sin(e) - Math.sin(a.a0)) - o.y * (Math.cos(e) - Math.cos(a.a0)))); a = a.end.next;
    }
    const g = Math.sqrt(Math.max(0, -area)) / rho, q = area < 0 ? (g < .12 ? 0 : rho * Math.min(1, g / .6)) : rho; // 0 = too small to see
    for (const l of loop) { l.rho = q; l.end.rho = q; }
  }
  /* 4. pieces of the edge, eps inside: drop arcs (turning +) and fillets (turning −) */
  const parts = [], open = arcs.filter(a => a.rho && a.rho < rho), balls = V.filter(v => v.rho).sort((p, q) => p.x - q.x);
  for (const a of arcs) if (a.rho) parts.push({ x: b[a.i].x, y: b[a.i].y, R: b[a.i].r + rho - a.rho - eps, a: a.a0, s: a.span, own: a, out: 1 });
  for (const v of balls) {
    const p = b[v.from], q = b[v.to], a0 = Math.atan2(p.y - v.y, p.x - v.x), a1 = Math.atan2(q.y - v.y, q.x - v.x), turn = mod(a0 - a1);
    parts.push({ x: v.x, y: v.y, R: v.rho + eps, a: a0, s: -(turn > Math.PI ? 1e-6 : Math.max(1e-6, turn)), own: v, out: -1 });
  }
  const segs = [];
  for (const c of parts) {
    const cuts = [], who = [], small = [];
    const cross = (x, y, R) => {
      const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy); if (d < 1e-9 || d >= c.R + R || d <= Math.abs(c.R - R)) return;
      const t = Math.atan2(dy, dx), h = Math.acos((d * d + c.R * c.R - R * R) / (2 * d * c.R));
      for (const g of [t + h, t - h]) { const k = c.s > 0 ? mod(g - c.a) : -mod(c.a - g); if (Math.abs(k) < Math.abs(c.s)) cuts.push(k); }
    };
    if (c.out < 0 || open.length) {
      let lo = 0, hi = balls.length; const x0 = c.x - c.R - rho - eps; while (lo < hi) { const m = (lo + hi) >> 1; balls[m].x < x0 ? lo = m + 1 : hi = m; }
      for (let k = lo; k < balls.length && balls[k].x <= c.x + c.R + rho + eps; k++) { const v = balls[k]; if (v === c.own || (c.out > 0 && (v === c.own.end || v.next === c.own)) || Math.abs(v.y - c.y) > c.R + v.rho + eps) continue; who.push(v); cross(v.x, v.y, v.rho + eps); }
      for (const a of open) { if (a === c.own || a.end === c.own || c.own.next === a) continue; const o = b[a.i]; if (Math.hypot(o.x - c.x, o.y - c.y) > c.R + o.r + rho) continue; small.push(a); cross(o.x, o.y, o.r + rho - a.rho - eps); }
    }
    const gone = k => {
      const x = c.x + c.R * Math.cos(c.a + k), y = c.y + c.R * Math.sin(c.a + k);
      return who.some(v => Math.hypot(v.x - x, v.y - y) < v.rho + eps - 1e-6) || small.some(a => { const o = b[a.i], d = Math.hypot(x - o.x, y - o.y); return d > o.r + rho - a.rho - eps + 1e-6 && d < o.r + rho && mod(Math.atan2(y - o.y, x - o.x) - a.a0) < a.span; });
    };
    const at = [0, ...cuts.sort((p, q) => Math.abs(p) - Math.abs(q)), c.s]; let cur = null;
    for (let k = 0; k + 1 < at.length; k++) {
      if (Math.abs(at[k + 1] - at[k]) < 1e-9) continue;
      if (gone((at[k] + at[k + 1]) / 2)) { cur = null; continue; }
      if (cur) cur.t1 = at[k + 1]; else segs.push(cur = { c, t0: at[k], t1: at[k + 1] });
    }
  }
  /* 5. walk the pieces end to start and step back out by eps */
  const P = (c, t) => [c.x + c.R * Math.cos(c.a + t), c.y + c.R * Math.sin(c.a + t)], dir = (c, t) => c.a + t + (c.out < 0 ? Math.PI : 0);
  const key = (x, y) => Math.floor(x) + ',' + Math.floor(y), starts = new Map();
  for (const s of segs) { s.p = P(s.c, s.t0); const k = key(...s.p); (starts.get(k) || starts.set(k, []).get(k)).push(s); }
  const find = ([x, y]) => { let best = null, bd = .5; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of starts.get(key(x + i, y + j)) || []) { if (s.done) continue; const d = Math.hypot(s.p[0] - x, s.p[1] - y); if (d < bd) { bd = d; best = s; } } return best; };
  const edge = ([x, y], a) => f2(x + eps * Math.cos(a)) + ' ' + f2(y + eps * Math.sin(a)), E = f2(eps);
  for (const s0 of segs) {
    if (s0.done) continue;
    let s = s0, d = 'M' + edge(s.p, dir(s.c, s.t0)), ok = false;
    for (;;) {
      const { c, t0, t1 } = s, e = P(c, t1), a = dir(c, t1), w = Math.abs(t1 - t0), R = f2(c.R + eps * c.out), go = c.s > 0 ? 1 : 0;
      if (w > 6.2) d += `A${R} ${R} 0 0 ${go} ${edge(P(c, (t0 + t1) / 2), dir(c, (t0 + t1) / 2))}A${R} ${R} 0 0 ${go} ${edge(e, a)}`;
      else if (w * R > .01) d += `A${R} ${R} 0 ${w > Math.PI ? 1 : 0} ${go} ${edge(e, a)}`;
      if (s !== s0) s.done = true;
      const n = find(e); if (!n) break;
      const turn = mod(dir(n.c, n.t0) - a);
      if (turn > .01 && turn < TAU - .01) d += `A${E} ${E} 0 ${turn > Math.PI ? 1 : 0} 1 ${edge(n.p, dir(n.c, n.t0))}`;
      s = n; if (s === s0) { ok = true; break; }
    }
    s0.done = true; if (ok) D += d + 'Z'; else fieldOutline.broken = (fieldOutline.broken || 0) + 1;
  }
  return D;
}
