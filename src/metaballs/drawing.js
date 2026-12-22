/* Drawing your own pattern. The canvas shows a grid of spots: click one to add or remove a dot,
 * drag across them to draw dots that are joined up, drag along a joint again to undo it.
 * A drawing is { n: [[column, row]…] counted from the centre, e: [[dot, dot]…] joints, tiles }. */
import { gridStep } from './patterns';

/* how many spots fit on each side of the centre; one on the very edge would be cut in half, so it is left out */
const reach = (g, p) => [Math.floor((g.W / 2 - p * .3) / p), Math.floor((g.H / 2 - p * .3) / p)];
const within = (v, m) => Math.max(-m, Math.min(m, Math.round(v))) + 0;
export const spotAt = (g, amount, x, y) => { const p = gridStep(g.W, g.H, amount), [nx, ny] = reach(g, p); return [within((x - g.W / 2) / p, nx), within((y - g.H / 2) / p, ny)]; };
const find = (o, [x, y]) => o.n.findIndex(q => q[0] === x && q[1] === y);
const joint = (o, a, b) => o.e.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
const add = (o, s) => { const i = find(o, s); if (i >= 0) return [o, i]; return [{ ...o, n: [...o.n, s] }, o.n.length]; };

export function removeDot(o, s) {
  const i = find(o, s); if (i < 0) return o; const down = k => (k > i ? k - 1 : k);
  return { ...o, n: o.n.filter((_, k) => k !== i), e: o.e.filter(q => !q.includes(i)).map(([a, b]) => [down(a), down(b)]) };
}
export const hasDot = (o, s) => find(o, s) >= 0;
export const addDot = (o, s) => add(o, s)[0];

/* One drag from spot to spot. `before` is the drawing when the drag began: only joints that were
 * already there are removed, so going back over your own line in one stroke never breaks it. */
export function stroke(o, from, to, before) {
  let at = from;
  while (at[0] !== to[0] || at[1] !== to[1]) {
    const next = [at[0] + Math.sign(to[0] - at[0]), at[1] + Math.sign(to[1] - at[1])], old = [find(before, at), find(before, next)];
    if (old[0] >= 0 && old[1] >= 0 && joint(before, ...old) >= 0) { const k = joint(o, find(o, at), find(o, next)); if (k >= 0) o = { ...o, e: o.e.filter((_, i) => i !== k) }; } else {
      let a, b; [o, a] = add(o, at); [o, b] = add(o, next);
      /* two diagonals through the same square would cross */
      const cross = at[0] !== next[0] && at[1] !== next[1] && joint(o, find(o, [at[0], next[1]]), find(o, [next[0], at[1]])) >= 0;
      if (joint(o, a, b) < 0 && !cross) o = { ...o, e: [...o.e, [a, b]] };
    }
    at = next;
  }
  return o;
}

/* the empty spots, drawn only on screen, never in an export */
export function drawSpots(ctx, w, g, amount, colour, over) {
  const k = w / g.W, p = gridStep(g.W, g.H, amount), [nx, ny] = reach(g, p);
  ctx.setTransform(k, 0, 0, k, 0, 0); ctx.fillStyle = colour; ctx.globalAlpha = .28; ctx.beginPath();
  for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) { const x = g.W / 2 + i * p, y = g.H / 2 + j * p; ctx.moveTo(x + p * .07, y); ctx.arc(x, y, p * .07, 0, Math.PI * 2); }
  ctx.fill();
  if (over) { ctx.beginPath(); ctx.arc(g.W / 2 + over[0] * p, g.H / 2 + over[1] * p, p * .3, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
}
