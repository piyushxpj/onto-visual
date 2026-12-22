/* Structured motion: every dot keeps to a track, the line its pattern is made of. A track gives a place
 * for any distance along it. Closed tracks (circles, loops) go round; open ones turn back at their ends. */
const wrap = (v, m) => ((v % m) + m) % m;

export function circleTrack(cx, cy, r, dir = 1) {
  return { closed: true, len: Math.PI * 2 * r, dir, at: s => [cx + r * Math.cos(s / r), cy + r * Math.sin(s / r)] };
}
export function lineTrack(pts, closed = false, dir = 1) {
  const all = closed ? [...pts, pts[0]] : pts, cum = [0]; for (let i = 1; i < all.length; i++) cum.push(cum[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
  const len = cum.at(-1), fold = s => { if (closed) return wrap(s, len); const q = wrap(s, 2 * len); return q > len ? 2 * len - q : q; };
  return { closed, len, dir, cum, at: s => { if (len < 1e-6) return all[0]; const q = fold(s); let a = 0, b = cum.length - 1; while (b - a > 1) { const m = (a + b) >> 1; cum[m] <= q ? a = m : b = m; } const t = (q - cum[a]) / (cum[b] - cum[a] || 1); return [all[a][0] + (all[b][0] - all[a][0]) * t, all[a][1] + (all[b][1] - all[a][1]) * t]; } };
}
/* Tracks for a joined-up piece: walk from an end, going as straight as possible, until every dot is on one.
 * Returns, per dot, its track and how far along it starts. */
export function pieceTracks(n, e, dir) {
  const next = n.map(() => []), place = n.map(() => null); e.forEach(([a, b]) => { next[a].push(b); next[b].push(a); });
  const walk = (from, first) => {
    const path = [from, first];
    for (;;) {
      const [a, b] = path.slice(-2), ux = n[b][0] - n[a][0], uy = n[b][1] - n[a][1]; let best = -1, bv = -1e9;
      for (const c of next[b]) { if (c === a || (path.includes(c) && c !== path[0])) continue; const vx = n[c][0] - n[b][0], vy = n[c][1] - n[b][1], v = (ux * vx + uy * vy) / Math.hypot(ux, uy) / Math.hypot(vx, vy) - (c === path[0] ? .01 : 0); if (v > bv) { bv = v; best = c; } }
      if (best < 0) return [path, false]; if (best === path[0]) return [path, true]; path.push(best);
    }
  };
  for (const i of [...n.keys()].sort((a, b) => next[a].length - next[b].length)) {
    if (place[i]) continue; if (!next[i].length) { place[i] = { track: lineTrack([n[i]]), s: 0 }; continue; }
    const fresh = next[i].find(j => !place[j]) ?? next[i][0], [path, closed] = walk(i, fresh), track = lineTrack(path.map(q => n[q]), closed, dir);
    path.forEach((q, k) => { if (!place[q]) place[q] = { track, s: track.cum[k] }; });
  }
  return place;
}
/* the shortest way from s to t */
export const toward = (track, s, t) => { if (!track.closed) return t - s; const d = wrap(t - s, track.len); return d > track.len / 2 ? d - track.len : d; };
