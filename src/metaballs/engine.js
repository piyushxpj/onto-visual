import { outline, outlineSized } from './geometry.js';
import { build, rng, FREE, SINGLE } from './patterns.js';
import { fieldOutline, share } from './field.js';

/* Everything is a pure function of (design, u), u = place in the loop 0–1, and frame(0) equals frame(1).
 * Preview, GIF, MP4 and SVG all draw from the same path, so what you see is what you export. */
export const MOTIONS = [
  ['drift', 'Drift'], ['merge', 'Merge'], ['gather', 'Gather'], ['breathe', 'Breathe'], ['connect', 'Connect'], ['appear', 'Appear'],
];
export const FORMATS = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920], wide: [1920, 1080] };

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), frac = v => v - Math.floor(v);
const smooth = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };

/* d.size, fluid, links, strength are 0–100 */
export function prepare(d) {
  const [W, H] = FORMATS[d.format] || FORMATS.square, b = build(d.pattern, { W, H, amount: d.amount * (d.format === 'wide' && !SINGLE.has(d.pattern) && !FREE.has(d.pattern) && d.pattern !== 'own' ? 16 / 9 : 1), shape: d.shape, seed: d.seed, nodes: d.nodes, mix: d.mix, own: d.own });
  return { ...b, W, H, drops: scatterDrops(b, W, H, d.seed) };
}

/* ---------- free drops: Drift, Merge, Gather and loose stills on any pattern, and every motion on the free patterns ---------- */
export const usesField = d => FREE.has(d.pattern) || ['drift', 'merge', 'gather'].includes(d.motion) || (d.motion === 'still' && d.loose > 0);
/* fixed joints matter unless the drops are off on their own */
export const usesLinks = d => !FREE.has(d.pattern) && !['drift', 'merge', 'gather'].includes(d.motion) && !(d.motion === 'still' && d.loose > 0);

/* Every dot becomes a drop with a home, a team it gathers with, and its own wandering path. Patterns
 * that repeat get copies past the edges that wander exactly alike, so nothing pops in at a border. */
function scatterDrops(b, W, H, seed) {
  const out = [], pad = b.p * 2.4, R = rng((seed ^ 0x5bd1e995) | 0);
  /* smooth random path: slow swings with random directions, whole turns per loop so it closes exactly */
  const path = () => { const w = [1, 2, 3].map(f => [f, R() * TAU, R() * TAU, (.75 + R() * .5) / f ** .8]); return u => { let x = 0, y = 0; for (const [f, a, c, k] of w) { x += k * Math.sin(TAU * f * u + a); y += k * Math.sin(TAU * f * u + c); } return [x * .5, y * .5]; }; };
  for (const pc of b.pieces) {
    const [px, py] = b.wrap;
    /* long chains gather in teams of up to four neighbours */
    const team = pc.whole || !pc.e.length ? [pc.n.map((_, i) => i)] : [], seen = new Set();
    if (!team.length) {
      const next = pc.n.map(() => []); pc.e.forEach(([i, j]) => { next[i].push(j); next[j].push(i); });
      for (const i of pc.n.keys()) { if (seen.has(i)) continue; const t = [i]; seen.add(i); for (let k = 0; k < t.length && t.length < 4; k++) for (const j of next[t[k]]) if (!seen.has(j) && t.length < 4) { seen.add(j); t.push(j); } team.push(t); }
    }
    for (const t of team) {
      const cx = t.reduce((s, i) => s + pc.n[i][0], 0) / t.length, cy = t.reduce((s, i) => s + pc.n[i][1], 0) / t.length;
      const beat = pc.beat ?? (pc.turn ? 0 : R()), group = path(), own = t.map(path), late = t.map(() => R()), quick = R(), alone = pc.whole || pc.turn;
      const [i0, i1] = px ? [Math.floor(-(cx + pad) / px), Math.ceil((W + pad - cx) / px)] : [0, 0], [j0, j1] = py ? [Math.floor(-(cy + pad) / py), Math.ceil((H + pad - cy) / py)] : [0, 0];
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = i * px, dy = j * py; if (cx + dx < -pad || cx + dx > W + pad || cy + dy < -pad || cy + dy > H + pad) continue;
        t.forEach((n, k) => out.push({ x: pc.n[n][0] + dx, y: pc.n[n][1] + dy, cx: cx + dx, cy: cy + dy, size: pc.size?.[n] ?? 1, beat, turn: pc.turn || 0, group, own: own[k], late: late[k], quick: alone ? 0 : quick, dash: (late[k] * 7.31) % 1 }));
      }
    }
  }
  return out;
}

/* come together, stay one for a moment, let go, rest apart (0 apart … 1 together) */
const gather = t => (t < .4 ? smooth(t / .4) : t < .52 ? 1 : t < .92 ? 1 - smooth((t - .52) / .4) : 0);

/* the same for the whole pattern, each drop setting off and leaving in its own time */
const pool = (t, late) => (t < .5 ? smooth((t - .04 - late * .1) / .34) : 1 - smooth((t - .56 - late * .1) / .34));

function fieldPath(g, d, u) {
  const { p } = g, S = d.strength / 100, m = d.motion, free = FREE.has(d.pattern), set = g.pieces[0]?.turn || g.pieces[0]?.beat !== undefined;
  const r0 = p * (free ? .26 + .32 * (d.size / 100) : .3 + .16 * (d.size / 100)), osc = .5 - .5 * Math.cos(TAU * u);
  const roam = (d.nodes || SINGLE.has(d.pattern) ? .65 : 1) * p * (free ? .85 : .5), side = Math.min(g.W, g.H);
  const turns = o => 1 + Math.floor(o * (d.dash || 0) / 100 * 3.999); // whole laps per loop, so different speeds still meet up at the end
  const walk = m === 'drift' ? roam * S : m === 'still' ? roam * (d.loose / 100) : m === 'gather' ? roam * .3 : m === 'merge' && !set ? p * .12 : 0, drops = [];
  /* Gather: only drops that live on the canvas, slimmed as they pool so the one big drop always fits */
  const list = m === 'gather' ? g.drops.filter(o => o.x >= 0 && o.x < g.W && o.y >= 0 && o.y < g.H) : g.drops;
  const slim = m === 'gather' ? Math.min(1, (side * .3) / (r0 * Math.sqrt(list.reduce((s, o) => s + o.size * o.size, 0)))) : 1;
  for (const o of list) {
    let { x, y } = o, r = r0 * o.size, loose = 1;
    if (m === 'merge') {
      const at = frac(u * turns(o.quick) + o.beat), w = gather(at) * S, k = loose = 1 - w, a = TAU * o.turn * smooth(u / .92), c = Math.cos(a), s = Math.sin(a), dx = (x - o.cx) * k, dy = (y - o.cy) * k;
      x = o.cx + dx * c - dy * s; y = o.cy + dx * s + dy * c;
    } else if (m === 'gather') {
      const w = pool(u, o.late) * S; loose = 1 - w; r *= 1 - (1 - slim) * w; x = g.W / 2 + (x - g.W / 2) * loose; y = g.H / 2 + (y - g.H / 2) * loose;
    } else if (m === 'breathe') r *= 1 + .16 * S * Math.sin(TAU * (u + o.late));
    else if (m === 'appear') { const t = frac(u + .3), lag = o.late * .2; r *= t < .5 ? smooth((t - lag) / .28) : 1 - smooth((t - .74 - lag * .3) / .18); }
    if (walk) { const a = o.group(u * turns(o.quick)), b = o.own(u * turns(m === 'drift' ? o.dash : 0)), q = m === 'gather' ? loose : 1; x += walk * (a[0] * .5 * q + b[0] * loose); y += walk * (a[1] * .5 * q + b[1] * loose); }
    drops.push({ x, y, r });
  }
  const rho = Math.max(.01, r0 * (d.fluidity / 100) * (free ? 1.1 : .9) * (m === 'breathe' ? 1 - .6 * S * osc : 1));
  return fieldOutline(share(drops), rho, Math.min(r0 * .1, rho * .6));
}

export function framePath(g, d, u) {
  if (usesField(d)) return fieldPath(g, d, u);
  const { W, H, p } = g, S = d.strength / 100, fluid = d.fluidity / 100, m = d.motion, r0 = p * (.3 + .16 * (d.size / 100));
  let r = r0, fl = fluid, D = '';
  const osc = .5 - .5 * Math.cos(TAU * u);
  if (m === 'breathe') { r = r0 * (1 - .12 * S * osc); fl = fluid * (1 - .85 * S * osc); }
  const keep = d.links / 100;
  for (const pc of g.pieces) {
    const nodes = pc.n; let scale = null, on = null;
    if (m === 'appear') {
      on = pc.ph.map(f => { const t = frac(u + .3), lag = (g.radial ? f : frac(f / 2.001)) * .22; return t < .5 ? smooth((t - lag) / .26) : 1 - smooth((t - .72 - lag * .5) / .16); });
      scale = on.map(v => clamp(v * 2));
    }
    const links = pc.e.map(([a, b], i) => {
      let k = pc.rnd[i] < keep || keep >= 1 ? 1 : 0;
      if (k && m === 'connect') { const f = (pc.ph[a] + pc.ph[b]) / 2, w = .5 - .5 * Math.cos(TAU * (u - f)); k = 1 - S * smooth(w * 1.25 - .12); }
      if (k && on) k = clamp(Math.min(on[a], on[b]) * 2 - 1);
      return { a, b, k };
    });
    /* draw every wrapped copy that can be seen */
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of nodes) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const big = pc.size ? r * Math.max(...pc.size) : r, rads = pc.size ? pc.size.map(q => q * r) : d.pattern === 'own' ? nodes.map(() => r) : null; x0 -= big; x1 += big; y0 -= big; y1 += big;
    const [px, py] = g.wrap, range = (lo, hi, per, size) => (per ? [Math.ceil((-hi) / per), Math.floor((size - lo) / per)] : [0, 0]);
    const [i0, i1] = range(x0, x1, px, W), [j0, j1] = range(y0, y1, py, H);
    const cut = r * .25; // a piece that only just pokes in would be a stray sliver
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const dx = i * px, dy = j * py;
      if (x1 + i * px < cut || x0 + i * px > W - cut || y1 + j * py < cut || y0 + j * py > H - cut) continue;
      const at = dx || dy ? nodes.map(([x, y]) => [x + dx, y + dy]) : nodes;
      D += rads ? outlineSized(at, links, rads, fl, scale) : outline(at, links, r, fl, scale, g.curve);
    }
  }
  return D;
}

export function draw(ctx, w, g, d, u) {
  const k = w / g.W, path = new Path2D(framePath(g, d, u));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = d.background; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  if (d.style === 'outline') { ctx.strokeStyle = d.color; ctx.lineWidth = d.line; ctx.lineJoin = 'round'; ctx.stroke(path); }
  else { ctx.fillStyle = d.color; ctx.fill(path); }
}

export function toSVG(g, d, u) {
  const paint = d.style === 'outline' ? `fill="none" stroke="${d.color}" stroke-width="${d.line}" stroke-linejoin="round"` : `fill="${d.color}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.W}" height="${g.H}" viewBox="0 0 ${g.W} ${g.H}" fill="none"><rect id="Background" width="${g.W}" height="${g.H}" fill="${d.background}"/><path id="Pattern" d="${framePath(g, d, u)}" ${paint}/></svg>`;
}
