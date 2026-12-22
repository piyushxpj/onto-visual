/* Exact outline of dots joined by fluid necks, as tangent arcs only (no raster, no booleans).
 *
 * A neck between two dots is bounded by two fillet arcs, each tangent to both dots. `al` is the angle
 * at which a fillet leaves the dot: bigger angle, fatter neck; at 90° the joint is a straight tube.
 * Where two joints meet at a dot they share the angle between them, so corners never overlap or crease.
 *
 * link strength k: 1 = full neck … BREAK = thinnest neck … 0 = separate dots. Below BREAK the neck has
 * snapped and each dot keeps a rounded tip that is pulled back in, the way a real drop separates. */
const TAU = Math.PI * 2, HALF = Math.PI / 2, DEG = Math.PI / 180;
const BREAK = 0.35, THIN = 0.14;
const mod = a => ((a % TAU) + TAU) % TAU;
const f2 = v => Math.round(v * 100) / 100;

/* fillet angle that gives a neck of half-thickness t (dots r, centres d apart) */
const angleFor = (t, r, d) => HALF - 2 * Math.atan((2 * (r - t)) / d);
const neckAt = (al, r, d) => r - (d / 2) * Math.tan((HALF - al) / 2);
/* close to its limit an angle eases onto it, so no tiny lump is left in a corner */
const settle = (al, lim) => {
  const g = lim - al, dead = (lim > 85 * DEG ? 1 : lim > 50 * DEG ? 17 : 8) * DEG, zone = dead + 12 * DEG;
  return g <= 0 ? lim : g < zone ? lim - Math.max(0, g - dead) * (zone / (12 * DEG)) : al;
};
const off90 = a => (Math.abs(a - HALF) < 0.6 * DEG ? HALF - 0.6 * DEG : a); // 90° exactly would be an infinite radius

/* nodes [[x,y]], links [{a,b,k}], r dot radius, fluid 0–1, scale optional per-node radius factor (unlinked dots only).
 * curve: the chain follows a circle, so its outer side may bulge past straight and full fluidity is a true arc */
export function outline(nodes, links, r, fluid, scale, curve) {
  let D = '';
  const out = nodes.map(() => []), half = [];
  for (const e of links) {
    if (e.k <= 0.001 || fluid <= 0) continue;
    const A = nodes[e.a], B = nodes[e.b], d = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (d < 1e-6) continue;
    const t = Math.atan2(B[1] - A[1], B[0] - A[0]);
    const h = { a: e.a, b: e.b, d, k: e.k, ta: t, tb: t + Math.PI }, g = { a: e.b, b: e.a, d, k: e.k, ta: t + Math.PI, tb: t };
    h.twin = g; g.twin = h; half.push(h, g); out[e.a].push(h); out[e.b].push(g);
  }
  nodes.forEach((p, i) => {
    if (out[i].length) return;
    const q = r * (scale ? scale[i] : 1); if (q < 0.05) return;
    const R = f2(q), y = f2(p[1]), x0 = f2(p[0] - q), x1 = f2(p[0] + q);
    D += `M${x0} ${y}A${R} ${R} 0 0 0 ${x1} ${y}A${R} ${R} 0 0 0 ${x0} ${y}Z`;
  });
  /* room on each side of every joint = half the angle to the next joint round the dot */
  for (const list of out) {
    if (!list.length) continue;
    list.sort((p, q) => mod(p.ta) - mod(q.ta));
    list.forEach((h, i) => {
      const n = list[(i + 1) % list.length], gap = list.length === 1 ? TAU : mod(n.ta - h.ta) || TAU;
      h.up = gap / 2; n.down = gap / 2;
    });
  }
  for (const h of half) {
    const { d } = h, room = Math.min(h.up, h.twin.down), lim = off90(Math.min(room, curve && room < 125 * DEG ? room : HALF)), low = d < 2 * r ? Math.acos(d / 2 / r) + 0.02 : 0;
    const full = Math.max(THIN * r, fluid * Math.max(r, neckAt(lim, r, d))), t = h.k > BREAK ? THIN * r + (full - THIN * r) * ((h.k - BREAK) / (1 - BREAK)) : THIN * r;
    h.lim = lim; h.al = Math.max(low, off90(settle(Math.min(lim, angleFor(t, r, d)), lim)));
  }
  for (const h of half) h.cut = h.k <= BREAK || (neckAt(h.al, r, h.d) + neckAt(h.twin.al, r, h.d)) < THIN * r * 0.9;
  for (const h of half) if (h.cut) { // both sides of a tip use the same angle
    h.sa = Math.min(angleFor(THIN * r, r, h.d), h.lim, h.twin.lim, h.up, h.down, 80 * DEG);
    h.sa = Math.max(0.05, h.sa);
  }
  const aUp = h => (h.cut ? h.sa : h.al);
  const pt = (i, a) => f2(nodes[i][0] + r * Math.cos(a)) + ' ' + f2(nodes[i][1] + r * Math.sin(a)), R = f2(r);
  const done = new Set();
  for (const h0 of half) {
    if (done.has(h0)) continue;
    let h = h0; D += 'M' + pt(h.a, h.ta + aUp(h));
    for (let guard = 0; guard < 20000; guard++) {
      done.add(h);
      let node, ang, back;
      if (!h.cut) {
        const f = h.d / 2 / Math.cos(h.al) - r, F = f2(Math.abs(f)); // past 90° the arc turns convex
        D += `A${F} ${F} 0 0 ${f > 0 ? 1 : 0} ${pt(h.b, h.tb - h.al)}`;
        node = h.b; ang = h.tb; back = h.al;
      } else {
        D += tip(nodes[h.a], h, r); D += pt(h.a, h.ta - h.sa);
        node = h.a; ang = h.ta; back = h.sa;
      }
      let next = null, bd = 99;
      for (const n of out[node]) { let dl = mod(ang - n.ta); if (dl < 1e-7) dl = TAU; if (dl < bd) { bd = dl; next = n; } }
      const sw = bd - back - aUp(next);
      if (sw > 0.002) D += `A${R} ${R} 0 ${sw > Math.PI ? 1 : 0} 0 ${pt(node, next.ta + aUp(next))}`;
      h = next; if (h === h0) break;
    }
    D += 'Z';
  }
  return D;
}

/* the pulled-back tip of a snapped neck: fillet out, round cap, fillet back */
function tip(p, h, r) {
  const m = h.d / 2, al = h.sa, y = m * Math.tan(al), f = m / Math.cos(al) - r, c0 = THIN * r;
  const touch = y > f ? (y * y - f * f) / (2 * f) : 0;                       // both tips just meet
  const thin = Math.sqrt(Math.max(0, (f + c0) ** 2 - y * y));               // or the tip would get thinner than THIN
  const x1 = Math.max(0, m - Math.max(touch, thin)), x = x1 * Math.min(1, h.k / BREAK);
  const q = m - x, L = Math.hypot(q, y), cap = L - f, cx = q / L, cy = y / L, ux = Math.cos(h.ta), uy = Math.sin(h.ta);
  const at = (u, v) => f2(p[0] + u * ux - v * uy) + ' ' + f2(p[1] + u * uy + v * ux), F = f2(f), C = f2(cap);
  return `A${F} ${F} 0 0 1 ${at(x + cap * cx, cap * cy)}A${C} ${C} 0 0 0 ${at(x + cap * cx, -cap * cy)}A${F} ${F} 0 0 1 `;
}

/* The same idea for dots of different sizes (`rads`, one per dot). One curve cannot reach from a big dot
 * to a tiny one, so a joint here is a dumbbell: a straight neck of half-thickness t whose shoulders are
 * fillets of radius q. Every piece is tangent to the next. Each side of a neck fits its own corner. */
export function outlineSized(nodes, links, rads, fluid, scale) {
  let D = '';
  const out = nodes.map(() => []), half = [];
  for (const e of links) {
    if (e.k <= 0.001 || fluid <= 0) continue;
    const A = nodes[e.a], B = nodes[e.b], d = Math.hypot(B[0] - A[0], B[1] - A[1]); if (d <= Math.abs(rads[e.a] - rads[e.b]) + 1e-6) continue;
    const t = Math.atan2(B[1] - A[1], B[0] - A[0]), h = { a: e.a, b: e.b, d, k: e.k, ta: t, tb: t + Math.PI }, g = { a: e.b, b: e.a, d, k: e.k, ta: t + Math.PI, tb: t };
    h.twin = g; g.twin = h; half.push(h, g); out[e.a].push(h); out[e.b].push(g);
  }
  nodes.forEach((p, i) => {
    if (out[i].length) return;
    const q = rads[i] * (scale ? scale[i] : 1); if (q < 0.05) return;
    const R = f2(q), y = f2(p[1]), x0 = f2(p[0] - q), x1 = f2(p[0] + q);
    D += `M${x0} ${y}A${R} ${R} 0 0 0 ${x1} ${y}A${R} ${R} 0 0 0 ${x0} ${y}Z`;
  });
  for (const list of out) {
    if (!list.length) continue;
    list.sort((p, q) => mod(p.ta) - mod(q.ta));
    list.forEach((h, i) => { const n = list[(i + 1) % list.length], gap = list.length === 1 ? TAU : mod(n.ta - h.ta) || TAU; h.up = gap / 2; n.down = gap / 2; });
  }
  /* where a shoulder leaves a dot of radius r: angle, and how far along the neck it ends */
  const lean = (r, t, q) => Math.asin(Math.min(1, (t + q) / (r + q))), along = (r, t, q) => (r + q) * Math.cos(lean(r, t, q));
  const room = (r, lim, t, q) => { const s = Math.sin(Math.min(lim, HALF)); return s > .999 ? q : Math.min(q, Math.max(0, (r * s - t) / (1 - s))); };
  for (const h of half) {
    const { d } = h, ra = rads[h.a], rb = rads[h.b], m = Math.min(ra, rb), thin = .14 * m, touch = d < ra + rb;
    h.cut = h.k <= BREAK && !touch;
    const la = h.cut ? Math.min(h.up, h.down) : h.up, lb = h.cut ? Math.min(h.twin.up, h.twin.down) : h.twin.down;
    let t = thin + (Math.max(thin, m * .96 * Math.min(1, fluid)) - thin) * Math.max(0, (h.k - BREAK) / (1 - BREAK));
    t = Math.min(t, .92 * ra * Math.sin(Math.min(la, HALF)), .92 * rb * Math.sin(Math.min(lb, HALF)));
    const wide = m * (.35 + .8 * fluid); let q = room(rb, lb, t, room(ra, la, t, wide));
    const fits = (t, q) => along(ra, t, q) + along(rb, t, q) <= d, least = Math.min(q, wide * .3);
    if (!h.cut && !fits(t, q)) {
      let lo = least, hi = q;
      if (fits(t, lo)) { for (let i = 0; i < 22; i++) { const c = (lo + hi) / 2; fits(t, c) ? lo = c : hi = c; } q = lo; }
      else { q = least; lo = t; hi = m; for (let i = 0; i < 22; i++) { const c = (lo + hi) / 2; fits(c, q) ? hi = c : lo = c; } t = hi; } // dots that overlap: just round the crease
    }
    h.t = t; h.q = q; h.al = lean(ra, t, q); h.be = lean(rb, t, q); h.x0 = along(ra, t, q); h.x1 = d - along(rb, t, q);
    if (h.cut) {
      /* snapped: a stub with a round end, pulled back into the dot as k goes to 0 */
      const end = h.x2 = (ra - t) + ((d + ra - rb) / 2 - ra) * (h.k / BREAK);
      if (end < h.x0) { h.al = Math.acos(Math.min(1, Math.max(-1, (end * end + (ra + q) ** 2 - (t + q) ** 2) / (2 * end * (ra + q))))); h.short = true; }
    }
  }
  const pt = (i, a) => f2(nodes[i][0] + rads[i] * Math.cos(a)) + ' ' + f2(nodes[i][1] + rads[i] * Math.sin(a)), done = new Set();
  for (const h0 of half) {
    if (done.has(h0)) continue;
    let h = h0; D += 'M' + pt(h.a, h.ta + h.al);
    for (let guard = 0; guard < 20000; guard++) {
      done.add(h); let node, ang, back; const P = nodes[h.a], ux = Math.cos(h.ta), uy = Math.sin(h.ta), at = (u, v) => f2(P[0] + u * ux - v * uy) + ' ' + f2(P[1] + u * uy + v * ux), Q = f2(h.q), T = f2(h.t), bend = p => (h.q > .02 ? `A${Q} ${Q} 0 0 1 ${p}` : `L${p}`);
      if (!h.cut) {
        D += bend(at(h.x0, h.t)) + (h.x1 - h.x0 > .02 ? `L${at(h.x1, h.t)}` : '') + bend(pt(h.b, h.tb - h.be)); node = h.b; ang = h.tb; back = h.be;
      } else {
        if (h.short) { /* the round end meets the shoulder directly */
          const cx = (rads[h.a] + h.q) * Math.cos(h.al), cy = (rads[h.a] + h.q) * Math.sin(h.al), k = h.t / (h.t + h.q), x = h.x2 + (cx - h.x2) * k, y = cy * k;
          D += bend(at(x, y)) + `A${T} ${T} 0 ${cx < h.x2 ? 1 : 0} 0 ${at(x, -y)}` + bend(pt(h.a, h.ta - h.al));
        } else D += bend(at(h.x0, h.t)) + `L${at(h.x2, h.t)}A${T} ${T} 0 0 0 ${at(h.x2, -h.t)}L${at(h.x0, -h.t)}` + bend(pt(h.a, h.ta - h.al));
        node = h.a; ang = h.ta; back = h.al;
      }
      let next = null, bd = 99; for (const n of out[node]) { let dl = mod(ang - n.ta); if (dl < 1e-7) dl = TAU; if (dl < bd) { bd = dl; next = n; } }
      const sw = bd - back - next.al, R = f2(rads[node]);
      if (sw > 0.002) D += `A${R} ${R} 0 ${sw > Math.PI ? 1 : 0} 0 ${pt(node, next.ta + next.al)}`;
      h = next; if (h === h0) break;
    }
    D += 'Z';
  }
  return D;
}
