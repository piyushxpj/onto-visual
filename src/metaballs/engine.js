import { outline } from './geometry.js';
import { build } from './patterns.js';

/* Everything is a pure function of (design, u), u = place in the loop 0–1, and frame(0) equals frame(1).
 * Preview, GIF, MP4 and SVG all draw from the same path, so what you see is what you export. */
export const MOTIONS = [
  ['still', 'Still'], ['connect', 'Connect'], ['breathe', 'Breathe'], ['flow', 'Flow'], ['wave', 'Wave'], ['appear', 'Appear'],
];
export const FORMATS = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920], wide: [1920, 1080] };

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), frac = v => v - Math.floor(v);
const smooth = t => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };

/* d.size, fluid, links, strength are 0–100 */
export function prepare(d) {
  const [W, H] = FORMATS[d.format] || FORMATS.square, b = build(d.pattern, { W, H, amount: d.amount * (d.format === 'wide' && !['spiral', 'square', 'rings', 'burst'].includes(d.pattern) ? 16 / 9 : 1), shape: d.shape, seed: d.seed });
  return { ...b, W, H };
}

export function framePath(g, d, u) {
  const { W, H, p } = g, S = d.strength / 100, fluid = d.fluidity / 100, m = d.motion, r0 = p * (.3 + .16 * (d.size / 100));
  let r = r0, fl = fluid, D = '';
  const osc = .5 - .5 * Math.cos(TAU * u);
  if (m === 'breathe') { r = r0 * (1 - .12 * S * osc); fl = fluid * (1 - .85 * S * osc); }
  const keep = d.links / 100;
  for (const pc of g.pieces) {
    let nodes = pc.n, scale = null, on = null;
    const lane = g.alternate ? pc.lane || 1 : 1;
    let ox = 0, oy = 0;
    if (m === 'flow') {
      if (g.radial) { const a = u * TAU * lane, c = Math.cos(a), s = Math.sin(a); nodes = nodes.map(([x, y]) => [W / 2 + (x - W / 2) * c - (y - H / 2) * s, H / 2 + (x - W / 2) * s + (y - H / 2) * c]); }
      else { ox = g.flow[0] * u * lane; oy = g.flow[1] * u * lane; }
    } else if (m === 'wave') {
      /* sideways ripple: dots slide past each other, so joints stretch a little but never crush */
      const wx = g.wrap[0] || W, A = (.42 * S * wx) / TAU / Math.max(1, Math.round(wx / 1080)), q = Math.max(1, Math.round(wx / 1080));
      nodes = nodes.map(([x, y]) => [x, y + A * Math.sin(TAU * ((x / wx) * q - u))]);
    } else if (m === 'appear') {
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
    x0 += ox - r; x1 += ox + r; y0 += oy - r; y1 += oy + r;
    const [px, py] = g.wrap, range = (lo, hi, per, size) => (per ? [Math.ceil((-hi) / per), Math.floor((size - lo) / per)] : [0, 0]);
    const [i0, i1] = range(x0, x1, px, W), [j0, j1] = range(y0, y1, py, H);
    const cut = m === 'flow' ? 0 : r * .25; // a piece that only just pokes in would be a stray sliver
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const dx = ox + i * px, dy = oy + j * py;
      if (x1 + i * px < cut || x0 + i * px > W - cut || y1 + j * py < cut || y0 + j * py > H - cut) continue;
      D += outline(dx || dy ? nodes.map(([x, y]) => [x + dx, y + dy]) : nodes, links, r, fl, scale, g.curve);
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
