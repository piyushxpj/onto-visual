import { outline, outlineSized } from './geometry.js';
import { build, rng, FREE, SINGLE } from './patterns.js';
import { fieldOutline, share } from './field.js';
import { pieceTracks, toward } from './tracks.js';
import { svgPaint } from '../colour.js';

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
  return { ...b, W, H, drops: scatterDrops(b, W, H, d.seed, structured(d)) };
}

/* ---------- free drops: Drift, Merge, Gather and loose stills on any pattern, and every motion on the free patterns ---------- */
export const usesField = d => FREE.has(d.pattern) || ['drift', 'merge', 'gather'].includes(d.motion) || (d.motion === 'still' && d.loose > 0);
/* fixed joints matter unless the drops are off on their own */
export const usesLinks = d => !FREE.has(d.pattern) && !['drift', 'merge', 'gather'].includes(d.motion) && !(d.motion === 'still' && d.loose > 0);

/* Every dot becomes a drop with a home, a team it gathers with, and its own wandering path. Patterns
 * that repeat get copies past the edges that wander exactly alike, so nothing pops in at a border. */
/* Drops and Random have no line to follow, so they always wander */
export const hasPath = pattern => pattern !== 'drops' && pattern !== 'random';
const structured = d => d.path === 'on' && hasPath(d.pattern);

function scatterDrops(b, W, H, seed, on) {
  const out = [], pad = b.p * 2.4, R = rng((seed ^ 0x5bd1e995) | 0);
  /* smooth random path: slow swings with random directions, whole turns per loop so it closes exactly */
  const path = () => { const w = [1, 2, 3].map(f => [f, R() * TAU, R() * TAU, (.75 + R() * .5) / f ** .8]); return u => { let x = 0, y = 0; for (const [f, a, c, k] of w) { x += k * Math.sin(TAU * f * u + a); y += k * Math.sin(TAU * f * u + c); } return [x * .5, y * .5]; }; };
  const pools = new Map(); // everything on one track, for Gather
  b.pieces.forEach((pc, index) => {
    const [px, py] = b.wrap, place = on ? (pc.on ? pc.n.map((_, i) => ({ track: pc.on, s: pc.s[i] })) : pieceTracks(pc.n, pc.e, index % 2 ? -1 : 1)) : null;
    /* long chains gather in teams of up to four neighbours */
    const all = [...pc.n.keys()], pairs = on && pc.on?.closed && !pc.e.length && all.length > 3;
    const team = pairs ? all.filter(i => i % 2 === 0 && i + 1 < all.length).map((i, k, l) => (k === l.length - 1 && all.length % 2 ? [i, i + 1, i + 2] : [i, i + 1])) : (pc.whole && !(on && pc.e.length)) || !pc.e.length ? [all] : [], seen = new Set();
    if (!team.length) {
      const next = pc.n.map(() => []); pc.e.forEach(([i, j]) => { next[i].push(j); next[j].push(i); });
      for (const i of pc.n.keys()) { if (seen.has(i)) continue; const t = [i]; seen.add(i); for (let k = 0; k < t.length && t.length < 4; k++) for (const j of next[t[k]]) if (!seen.has(j) && t.length < 4) { seen.add(j); t.push(j); } team.push(t); }
    }
    for (const t of team) {
      const cx = t.reduce((s, i) => s + pc.n[i][0], 0) / t.length, cy = t.reduce((s, i) => s + pc.n[i][1], 0) / t.length;
      const beat = pc.beat ?? (pc.turn ? 0 : R()), group = path(), own = t.map(path), late = t.map(() => R()), quick = R(), alone = !on && (pc.whole || pc.turn);
      const mid = t[t.length >> 1], home = place?.[mid], base = home && home.s + t.reduce((q, i) => q + (place[i].track === home.track ? toward(home.track, home.s, place[i].s) : 0), 0) / t.length;
      const reach = on && t.some(i => place[i].track.closed) ? Math.max(...t.map(i => place[i].track.len)) : 0;
      const [i0, i1] = px ? [Math.floor(-(cx + pad + reach) / px), Math.ceil((W + pad + reach - cx) / px)] : [0, 0], [j0, j1] = py ? [Math.floor(-(cy + pad + reach) / py), Math.ceil((H + pad + reach - cy) / py)] : [0, 0];
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = i * px, dy = j * py; if (cx + dx < -pad - reach || cx + dx > W + pad + reach || cy + dy < -pad - reach || cy + dy > H + pad + reach) continue;
        t.forEach((n, k) => out.push({ x: pc.n[n][0] + dx, y: pc.n[n][1] + dy, cx: cx + dx, cy: cy + dy, size: pc.size?.[n] ?? 1, beat, turn: pc.turn || 0, group, own: own[k], late: late[k], quick: alone ? 0 : quick, dash: (late[k] * 7.31) % 1, ...(on && lane(place[n], home, base, i + ',' + j, pc.size?.[n] ?? 1, pc.cap, dx, dy)) }));
      }
    }
  });
  return out;

  /* where a drop runs on its track: s its start, team how far to its team's meeting place, pool to everyone's */
  function lane({ track, s }, home, base, copy, size, cap, dx, dy) {
    const key = pools.get(track) || pools.set(track, new Map()).get(track), pool = key.get(copy) || key.set(copy, { sum: 0 }).get(copy); pool.sum += size * size;
    const same = track === home.track, away = same ? null : home.track.at(base);
    return { track, s, dx, dy, pool, cap: cap || b.p * 1.05, team: same ? toward(track, s, base) : 0, meet: away && [away[0] + dx, away[1] + dy], all: toward(track, s, track.closed ? -track.len / 4 : track.len / 2) };
  }
}

/* Structured: the drop only ever moves along its own track */
function onTrack(o, d, u, p, r0, S) {
  const k = o.track, dir = k.dir, m = d.motion, laps = 1 + Math.floor(o.dash * (d.dash || 0) / 100 * 3.999), fast = 1 + Math.floor(o.quick * (d.dash || 0) / 100 * 3.999);
  const round = k.closed ? dir * k.len * u : 0; let s = o.s, r = r0 * o.size, x, y;
  if (m === 'drift') { s += round * laps + p * (k.closed ? .5 : .85) * S * o.own(u * laps)[0]; }
  else {
    const w = (m === 'merge' ? gather(frac(u * fast + o.beat)) : pool(u, o.late)) * S; s += round + (m === 'merge' ? o.team : o.all) * w;
    if (m === 'gather') r *= 1 - (1 - Math.min(1, o.cap / (r0 * Math.sqrt(o.pool.sum)))) * w;
    if (m === 'merge' && o.meet) { [x, y] = k.at(s); x += o.dx; y += o.dy; return { x: x + (o.meet[0] - x) * w, y: y + (o.meet[1] - y) * w, r }; }
  }
  [x, y] = k.at(s); if (k.len < 1e-6 && m === 'drift') { const a = o.own(u); x += p * .12 * S * a[0]; y += p * .12 * S * a[1]; } // a lone dot just stirs
  return { x: x + o.dx, y: y + o.dy, r };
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
  const track = structured(d) && ['drift', 'merge', 'gather'].includes(m);
  for (const o of track ? g.drops : list) {
    if (track) { drops.push(onTrack(o, d, u, p, r0, S)); continue; }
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
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.fillStyle = d.background; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  if (d.style === 'outline') { ctx.strokeStyle = d.color; ctx.lineWidth = d.line; ctx.lineJoin = 'round'; ctx.stroke(path); }
  else { ctx.fillStyle = d.color; ctx.fill(path); }
}

export function toSVG(g, d, u) {
  const paint = d.style === 'outline' ? `fill="none" ${svgPaint('stroke', d.color)} stroke-width="${d.line}" stroke-linejoin="round"` : svgPaint('fill', d.color);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.W}" height="${g.H}" viewBox="0 0 ${g.W} ${g.H}" fill="none"><rect id="Background" width="${g.W}" height="${g.H}" ${svgPaint('fill', d.background)}/><path id="Pattern" d="${framePath(g, d, u)}" ${paint}/></svg>`;
}
