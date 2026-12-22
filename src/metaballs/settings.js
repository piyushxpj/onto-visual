import { PATTERNS, SHAPES, HAS_SHAPES, FREE } from './patterns';
import { MOTIONS, FORMATS, usesField } from './engine';

/* A design = doc (mode, pattern, motion, seed) + dials. Static keeps the chosen motion for later. Only dials that do something right now are shown;
 * the hidden ones keep their last value. */
export const DOC = { mode: 'animate', pattern: 'drops', motion: 'drift', seed: 7, nodes: 0 };
export const DIALS = {
  shape: { shape: 'mixed', fluidity: 50, dotSize: 45, amount: 8, sizeMix: 50, looseness: 0, connected: 100 },
  motion: { loopSeconds: 20, strength: 100 },
  look: { style: 'fill', lineThickness: 6, pattern: '#0A0A0A', background: '#FF98D7' },
  canvas: { format: 'square' },
};
const opt = list => list.map(([value, label]) => ({ value, label }));
export const FORMAT_LABELS = [['square', 'Square 1:1'], ['portrait', 'Portrait 4:5'], ['story', 'Story 9:16'], ['wide', 'Wide 16:9']];
export const USES_STRENGTH = new Set(['drift', 'merge', 'gather', 'connect', 'breathe']);
/* free patterns have no fixed joints to open and close */
/* Gather only shows where it differs from Merge */
export const motionsFor = (pattern, nodes) => MOTIONS.filter(([k]) => (k !== 'connect' || !FREE.has(pattern)) && (k !== 'gather' || pattern === 'chain' || (!nodes && pattern !== 'duo' && pattern !== 'circle')));
export const keepMotion = doc => (motionsFor(doc.pattern, doc.nodes).some(([k]) => k === doc.motion) ? doc : { ...doc, motion: doc.motion === 'gather' ? 'merge' : DOC.motion });
export const usesLinks = (pattern, motion, loose) => !usesField({ pattern, motion, loose });

export function dialConfig({ shapes, outline, motion, links, amount, mix }, v) {
  const s = v.shape, m = v.motion, l = v.look;
  return {
    shape: {
      ...(shapes && { shape: { type: 'select', options: opt(SHAPES), default: s.shape } }),
      fluidity: [s.fluidity, 0, 100, 1], dotSize: [s.dotSize, 0, 100, 1], ...(amount && { amount: [s.amount, 5, 24, 1] }), ...(mix && { sizeMix: [s.sizeMix, 0, 100, 1] }), ...(motion === 'still' && { looseness: [s.looseness, 0, 100, 1] }), ...(links && { connected: [s.connected, 0, 100, 1] }),
    },
    ...(motion !== 'still' && { motion: { loopSeconds: [m.loopSeconds, 1, 30, .5], ...(USES_STRENGTH.has(motion) && { strength: [m.strength, 10, 100, 1] }) } }),
    look: {
      style: { type: 'select', options: opt([['fill', 'Filled'], ['outline', 'Outlined']]), default: l.style },
      ...(outline && { lineThickness: [l.lineThickness, 1, 20, .5] }),
      pattern: { type: 'color', default: l.pattern }, background: { type: 'color', default: l.background },
    },
    canvas: { format: { type: 'select', options: opt(FORMAT_LABELS), default: v.canvas.format } },
  };
}

/* 0 = the whole pattern */
export const NODES = [[2, '2'], [3, '3'], [4, '4'], [6, '6'], [8, '8'], [0, 'All']];

/* [background, pattern] */
export const COLOURS = [['#E6F2E6', '#132619'], ['#FF98D7', '#0A0A0A'], ['#F17400', '#0A0A0A'], ['#554FD6', '#FFFFFF'], ['#554FD6', '#FF98D7'], ['#00B688', '#0A0A0A'], ['#0A0A0A', '#F17400'], ['#0A0A0A', '#FF98D7'], ['#F3F2EE', '#0A0A0A'], ['#FFFFFF', '#554FD6']];

const fold = (tpl, given) => Object.fromEntries(Object.entries(tpl).map(([k, d]) => [k, given?.[k] ?? d]));
export const mergeDials = (base, given) => Object.fromEntries(Object.entries(base).map(([k, f]) => [k, fold(f, given?.[k])]));
const known = (list, id, d) => (list.some(q => q[0] === id) ? id : d);
export function normalise(data) {
  const doc = fold(DOC, data?.doc), dials = mergeDials(DIALS, data?.dials);
  /* designs saved before the Animate / Static switch: Still is now Static; Flow and Wave are now Drift */
  if (data?.doc && !data.doc.mode) doc.mode = data.doc.motion === 'still' ? 'static' : 'animate';
  if (doc.mode !== 'static') doc.mode = 'animate';
  doc.nodes = known(NODES, doc.nodes, 0);
  doc.pattern = known(PATTERNS, doc.pattern, DOC.pattern); doc.motion = keepMotion(doc).motion;
  if (!FORMATS[dials.canvas.format]) dials.canvas.format = 'square';
  return { doc, dials };
}
/* the flat form the engine draws */
export const design = ({ doc, dials: v }) => ({
  ...doc, motion: doc.mode === 'static' ? 'still' : doc.motion, shape: v.shape.shape, fluidity: v.shape.fluidity, size: v.shape.dotSize, amount: v.shape.amount, mix: v.shape.sizeMix, loose: v.shape.looseness, links: v.shape.connected,
  strength: v.motion.strength, loop: v.motion.loopSeconds, style: v.look.style, line: v.look.lineThickness, color: v.look.pattern, background: v.look.background, format: v.canvas.format,
});

export function surprise(mode) {
  const any = l => l[(Math.random() * l.length) | 0], between = (a, b) => Math.round(a + Math.random() * (b - a)), [background, pattern] = any(COLOURS), id = any([...PATTERNS, ['drops'], ['drops']])[0], nodes = any([0, 0, 0, 2, 3, 4]);
  return {
    doc: { mode, pattern: id, motion: any([...motionsFor(id, nodes), ['drift'], ['merge']])[0], seed: (Math.random() * 1e9) | 0, nodes },
    dials: {
      shape: { shape: any(SHAPES.slice(0, -1))[0], fluidity: between(32, 70), dotSize: between(30, 65), amount: between(7, 14), connected: any([100, 100, 85]), sizeMix: between(20, 80), looseness: any([0, 0, between(30, 100)]) },
      look: { style: Math.random() < .75 ? 'fill' : 'outline', pattern, background },
    },
  };
}
export { HAS_SHAPES };
