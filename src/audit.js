/* Dev-only geometry audit. In the dev server console:  (await import('/src/audit.js')).run()
 * For every pattern × a spread of settings it generates a layout and checks:
 *  - nan:      path data or positions contain NaN
 *  - split:    a group that should be one shape came out as several pieces
 *  - overlap:  two node boxes overlap
 *  - crossing: a link runs through a node it doesn't belong to
 *  - dead:     a layout control that doesn't change the layout */
import paper from 'paper/dist/paper-core';
import * as E from './engine';

const P = paper;
const SAMPLES = {
  cascade: '/imagine\n/imagine\n/imagine\n/imagine\n/imagine',
  quote: "IDEAS DON'T\n+ RUN OUT\nTHEY MULTIPLY.\nTHE MORE\nYOU SHARE, -- THE MORE\nYOU GET.\n\nFLUID -- NODES",
  chain: 'Research\nDefine\nSketch\nPrototype\nTest\nShip\nLearn\nRepeat',
  tree: 'Product\n  Discover\n    Interviews\n    Analytics\n  Design\n    Flows\n    UI kit\n  Build\n    Web\n    iOS',
  radial: 'Brand\nVoice\nColour\nType\nMotion\nIcons\nLayout',
  grid: 'Plan\nMake\nTest\nShip\nLearn\nTune\nGrow\nShare\nRest',
  free: 'Start here\nThen this',
};
const LAYOUT = {
  cascade: { gap: [0, 30, 200], stagger: [0, 150, 500] },
  quote: { gap: [0, 30, 200], hgap: [8, 56, 300], drift: [0, 0.9, 2] },
  chain: { hgap: [8, 48, 300], gap: [0, 40, 200], perRow: [1, 4, 12] },
  tree: { gap: [0, 20, 160], indent: [0, 24, 200] },
  radial: { spreadX: [20, 150, 600], spreadY: [20, 150, 600], rotate: [0, 0, 300] },
  grid: { cols: [1, 3, 10], hgap: [8, 48, 300], gap: [0, 40, 200], links: [0, 0.6, 1] },
  free: { gap: [0, 30, 200] },
};
const BASE = { style: 'fill', fill: '#fff', line: '#fff', text: '#000', bg: '#000', stroke: 3, pill: false, radius: 14, neck: 18, fillet: 16, padX: 22, padY: 12, font: 'Inter', weight: '400', size: 44, track: -0.5, upper: false, showBg: true, withText: true, split: true };
const STYLES = [{}, { pill: true }, { neck: 4, fillet: 0 }, { neck: 60, fillet: 40 }, { size: 14, padX: 6, padY: 3 }, { size: 120 }, { radius: 0 }];
const mid = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v[1]]));

function check(pattern, S, seed = 7) {
  E.setSettings(S);
  const G = E.generate(pattern, SAMPLES[pattern], seed), g = E.build(G), out = [];
  const boxes = G.nodes.map(n => ({ id: n.id, b: g.boxes.get(n.id) }));
  if (G.nodes.some(n => !isFinite(n.x) || !isFinite(n.y)) || g.comps.some(c => /NaN/.test(c.d))) out.push('nan');
  // expected groups from links
  const par = {}, find = x => (par[x] === undefined || par[x] === x ? x : (par[x] = find(par[x])));
  G.edges.forEach(e => { par[find(e.a)] = find(e.b); });
  const groups = new Set(G.nodes.map(n => find(n.id))).size;
  const pieces = g.comps.reduce((s, c) => {
    const kids = c.item.children ? c.item.children : [c.item];
    const ref = kids.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a));
    return s + kids.filter(k => k.clockwise === ref.clockwise).length;
  }, 0);
  if (pieces !== groups) out.push(`split(${pieces}/${groups})`);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i].b, b = boxes[j].b;
    if (a.x0 < b.x1 - 1 && b.x0 < a.x1 - 1 && a.y0 < b.y1 - 1 && b.y0 < a.y1 - 1) out.push('overlap');
  }
  g.edgeGeo.forEach(eg => {
    const e = G.edges[eg.i], path = new P.CompoundPath(eg.d);
    boxes.forEach(({ id, b }) => {
      if (id === e.a || id === e.b) return;
      const r = new P.Path.Rectangle(new P.Rectangle(b.x0 + 2, b.y0 + 2, b.w - 4, b.h - 4));
      if (path.intersects(r) || path.children.some(c => r.contains(c.bounds.center))) out.push('crossing');
    });
  });
  return { out: [...new Set(out)], G };
}
const sig = G => G.nodes.map(n => `${Math.round(n.x)},${Math.round(n.y)}`).join(' ') + '|' + G.edges.length;

export function run() {
  const rows = [];
  for (const p of Object.keys(SAMPLES)) {
    for (const st of STYLES) {
      for (const [k, vals] of Object.entries(LAYOUT[p])) for (const val of vals) {
        const S = { ...BASE, ...st, L: { ...mid(LAYOUT[p]), [k]: val } };
        for (const seed of [7, 99, 1234]) {
          const r = check(p, S, seed);
          if (r.out.length) rows.push({ pattern: p, style: JSON.stringify(st), [k]: val, seed, issues: r.out.join(' ') });
        }
      }
    }
    // every layout control must change the layout
    for (const [k, vals] of Object.entries(LAYOUT[p])) {
      const a = check(p, { ...BASE, L: { ...mid(LAYOUT[p]), [k]: vals[0] } }).G, b = check(p, { ...BASE, L: { ...mid(LAYOUT[p]), [k]: vals[2] } }).G;
      if (sig(a) === sig(b)) rows.push({ pattern: p, control: k, issues: 'dead' });
    }
  }
  return rows;
}
