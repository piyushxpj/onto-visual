import { PATTERNS, SHAPES, HAS_SHAPES, FREE } from './patterns';
import { MOTIONS, FORMATS, hasPath } from './engine';
import { MAIN_PAIRS } from '../colour-sets';

/* A design = doc (mode, pattern, motion, seed) + dials. Static keeps the chosen motion for later. Looseness belongs to Static and
 * the motion dials to Animate; every other dial always shows, disabled while it would do nothing. */
export const DOC = { mode: 'animate', pattern: 'drops', motion: 'drift', path: 'on', seed: 7, nodes: 0, sizes: 'auto', speeds: {}, own: { n: [], e: [], tiles: 1 } };
/* Speed 1 is a 20 second loop, 2 is 10 seconds… Each motion remembers its own */
export const SPEEDS = { drift: 1, merge: 2, gather: 2, breathe: 4, connect: 4, appear: 4 };
export const loopFor = speed => Math.round(200 / speed) / 10;
export const DIALS = {
  shape: { shape: 'mixed', fluidity: 50, dotSize: 45, amount: 8, sizeMix: 50, looseness: 0, connected: 100 },
  motion: { speed: 1, speedMix: 0, strength: 100 },
  look: { style: 'fill', lineThickness: 6, pattern: '#0A0A0A', background: '#FF98D7' },
  canvas: { format: 'square' },
};
const opt = list => list.map(([value, label]) => ({ value, label }));
export const FORMAT_LABELS = [['square', 'Square 1:1'], ['portrait', 'Portrait 4:5'], ['story', 'Story 9:16'], ['wide', 'Wide 16:9']];
export const USES_STRENGTH = new Set(['drift', 'merge', 'gather', 'connect', 'breathe']);
/* free patterns have no fixed joints to open and close */
/* Gather only shows where it differs from Merge */
export const pairsUp = (pattern, nodes, path) => pattern === 'circle' && path === 'on' && (!nodes || nodes > 3); // a structured circle merges two by two
export const usesPath = (pattern, motion) => hasPath(pattern) && ['drift', 'merge', 'gather'].includes(motion);
export const motionsFor = (pattern, nodes, path) => MOTIONS.filter(([k]) => (k !== 'connect' || !FREE.has(pattern)) && (k !== 'gather' || pattern === 'chain' || pairsUp(pattern, nodes, path) || (!nodes && pattern !== 'duo' && pattern !== 'circle')));
export const keepMotion = doc => (motionsFor(doc.pattern, doc.nodes, doc.path).some(([k]) => k === doc.motion) ? doc : { ...doc, motion: doc.motion === 'gather' ? 'merge' : DOC.motion });
/* until someone chooses, Drops come in random sizes and the other patterns in equal ones */
export const sizesOf = doc => (doc.sizes === 'auto' ? (doc.pattern === 'drops' ? 'random' : 'equal') : doc.sizes);
export const usesSpeedMix = (pattern, motion, nodes, path) => motion === 'drift' || (motion === 'merge' && (pairsUp(pattern, nodes, path) || (!nodes && pattern !== 'duo' && pattern !== 'circle')));

export function dialConfig(still, v) {
  const s = v.shape, m = v.motion, l = v.look;
  return {
    shape: {
      shape: { type: 'select', options: opt(SHAPES), default: s.shape },
      fluidity: [s.fluidity, 0, 100, 1], dotSize: [s.dotSize, 0, 100, 1], amount: [s.amount, 5, 24, 1], sizeMix: [s.sizeMix, 0, 100, 1], ...(still && { looseness: [s.looseness, 0, 100, 1] }), connected: [s.connected, 0, 100, 1],
    },
    ...(!still && { motion: { speed: [m.speed, .5, 10, .25], speedMix: [m.speedMix, 0, 100, 1], strength: [m.strength, 10, 100, 1] } }),
    look: {
      style: { type: 'select', options: opt([['fill', 'Filled'], ['outline', 'Outlined']]), default: l.style },
      lineThickness: [l.lineThickness, 1, 20, .5],
      pattern: { type: 'color', default: l.pattern }, background: { type: 'color', default: l.background },
    },
    canvas: { format: { type: 'select', options: opt(FORMAT_LABELS), default: v.canvas.format } },
  };
}

/* the dials, by label, that do nothing with these choices */
export const idleDials = ({ shapes, outline, motion, links, amount, mix, dash }) => Object.entries({ Shape: shapes, Amount: amount, 'Size Mix': mix, Connected: links, 'Line Thickness': outline, 'Speed Mix': dash, Strength: USES_STRENGTH.has(motion) }).filter(q => !q[1]).map(q => q[0]);

/* 0 = the whole pattern */
export const NODES = [[2, '2'], [3, '3'], [4, '4'], [6, '6'], [8, '8'], [0, 'All']];

/* [background, pattern] */
export const COLOURS = [['#E6F2E6', '#132619'], ['#FF98D7', '#0A0A0A'], ['#F17400', '#0A0A0A'], ['#554FD6', '#FFFFFF'], ['#554FD6', '#FF98D7'], ['#00B688', '#0A0A0A'], ['#0A0A0A', '#F17400'], ['#0A0A0A', '#FF98D7'], ['#F3F2EE', '#0A0A0A'], ['#FFFFFF', '#554FD6']];

const fold = (tpl, given) => Object.fromEntries(Object.entries(tpl).map(([k, d]) => [k, given?.[k] ?? d]));
export const mergeDials = (base, given) => Object.fromEntries(Object.entries(base).map(([k, f]) => [k, fold(f, given?.[k])]));
const known = (list, id, d) => (list.some(q => q[0] === id) ? id : d);
export function cleanOwn(o) {
  const n = (Array.isArray(o?.n) ? o.n : []).filter(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isInteger(v) && Math.abs(v) < 60)).slice(0, 600);
  const e = (Array.isArray(o?.e) ? o.e : []).filter(q => Array.isArray(q) && q[0] !== q[1] && n[q[0]] && n[q[1]]);
  return { n, e, tiles: [1, 2, 3].includes(o?.tiles) ? o.tiles : 1 };
}
export function normalise(data) {
  const doc = fold(DOC, data?.doc), dials = mergeDials(DIALS, data?.dials), was = data?.dials?.motion;
  /* designs saved with Loop Seconds instead of Speed */
  if (was?.loopSeconds && !was.speed) dials.motion.speed = Math.min(10, Math.max(.5, Math.round(80 / was.loopSeconds) / 4));
  doc.speeds = Object.fromEntries(Object.entries(doc.speeds || {}).filter(([k, v]) => SPEEDS[k] && v >= .5 && v <= 10));
  if (!['auto', 'equal', 'random'].includes(doc.sizes)) doc.sizes = 'auto';
  doc.own = cleanOwn(doc.own);
  /* designs saved before the Animate / Static switch: Still is now Static; Flow and Wave are now Drift */
  if (data?.doc && !data.doc.mode) doc.mode = data.doc.motion === 'still' ? 'static' : 'animate';
  if (doc.mode !== 'static') doc.mode = 'animate';
  /* presets saved before Structured keep the free motion they had */
  if (data?.doc && !data.doc.path) doc.path = 'free';
  if (doc.path !== 'free') doc.path = 'on';
  doc.nodes = known(NODES, doc.nodes, 0);
  doc.pattern = known([...PATTERNS, ['own']], doc.pattern, DOC.pattern); doc.motion = keepMotion(doc).motion;
  if (!FORMATS[dials.canvas.format]) dials.canvas.format = 'square';
  return { doc, dials };
}
/* the flat form the engine draws */
export const design = ({ doc, dials: v }) => ({
  ...doc, motion: doc.mode === 'static' ? 'still' : doc.motion, shape: v.shape.shape, fluidity: v.shape.fluidity, size: v.shape.dotSize, amount: v.shape.amount, mix: sizesOf(doc) === 'random' ? v.shape.sizeMix : 0, dash: usesSpeedMix(doc.pattern, doc.motion, doc.nodes, doc.path) ? v.motion.speedMix : 0, loose: v.shape.looseness, links: v.shape.connected,
  strength: v.motion.strength, loop: loopFor(v.motion.speed), style: v.look.style, line: v.look.lineThickness, color: v.look.pattern, background: v.look.background, format: v.canvas.format,
});

export function surprise(mode) {
  const any = l => l[(Math.random() * l.length) | 0], between = (a, b) => Math.round(a + Math.random() * (b - a)), [background, pattern] = any([...COLOURS, ...MAIN_PAIRS]), id = any([...PATTERNS, ['drops'], ['drops']])[0], nodes = any([0, 0, 0, 2, 3, 4]), motion = any([...motionsFor(id, nodes, 'on'), ['drift'], ['merge']])[0];
  return {
    doc: { mode, pattern: id, motion, path: 'on', seed: (Math.random() * 1e9) | 0, nodes, sizes: any(['auto', 'auto', 'random', 'equal']) },
    dials: {
      shape: { shape: any(SHAPES.slice(0, -1))[0], fluidity: between(32, 70), dotSize: between(30, 65), amount: between(7, 14), connected: any([100, 100, 85]), sizeMix: between(20, 80), looseness: any([0, 0, between(30, 100)]) },
      motion: { speed: SPEEDS[motion], speedMix: any([0, 0, between(20, 80)]) },
      look: { style: Math.random() < .75 ? 'fill' : 'outline', pattern, background },
    },
  };
}
export { HAS_SHAPES };
