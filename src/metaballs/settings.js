import { PATTERNS, SHAPES, HAS_SHAPES } from './patterns';
import { MOTIONS, FORMATS } from './engine';

/* A design = doc (pattern, motion, seed) + dials. Only dials that do something right now are shown;
 * the hidden ones keep their last value. */
export const DOC = { pattern: 'random', motion: 'connect', seed: 7 };
export const DIALS = {
  shape: { shape: 'mixed', fluidity: 42, dotSize: 45, amount: 10, connected: 100 },
  motion: { loopSeconds: 5, strength: 100 },
  look: { style: 'fill', lineThickness: 6, pattern: '#0A0A0A', background: '#FF98D7' },
  canvas: { format: 'square' },
};
const opt = list => list.map(([value, label]) => ({ value, label }));
export const FORMAT_LABELS = [['square', 'Square 1:1'], ['portrait', 'Portrait 4:5'], ['story', 'Story 9:16'], ['wide', 'Wide 16:9']];
export const USES_STRENGTH = new Set(['connect', 'breathe', 'wave']);

export function dialConfig({ shapes, outline, motion }, v) {
  const s = v.shape, m = v.motion, l = v.look;
  return {
    shape: {
      ...(shapes && { shape: { type: 'select', options: opt(SHAPES), default: s.shape } }),
      fluidity: [s.fluidity, 0, 100, 1], dotSize: [s.dotSize, 0, 100, 1], amount: [s.amount, 5, 24, 1], connected: [s.connected, 0, 100, 1],
    },
    ...(motion !== 'still' && { motion: { loopSeconds: [m.loopSeconds, 1, 12, .5], ...(USES_STRENGTH.has(motion) && { strength: [m.strength, 10, 100, 1] }) } }),
    look: {
      style: { type: 'select', options: opt([['fill', 'Filled'], ['outline', 'Outlined']]), default: l.style },
      ...(outline && { lineThickness: [l.lineThickness, 1, 20, .5] }),
      pattern: { type: 'color', default: l.pattern }, background: { type: 'color', default: l.background },
    },
    canvas: { format: { type: 'select', options: opt(FORMAT_LABELS), default: v.canvas.format } },
  };
}

/* [background, pattern] */
export const COLOURS = [['#FF98D7', '#0A0A0A'], ['#F17400', '#0A0A0A'], ['#554FD6', '#FFFFFF'], ['#554FD6', '#FF98D7'], ['#00B688', '#0A0A0A'], ['#0A0A0A', '#F17400'], ['#0A0A0A', '#FF98D7'], ['#F3F2EE', '#0A0A0A'], ['#FFFFFF', '#554FD6']];

const fold = (tpl, given) => Object.fromEntries(Object.entries(tpl).map(([k, d]) => [k, given?.[k] ?? d]));
export const mergeDials = (base, given) => Object.fromEntries(Object.entries(base).map(([k, f]) => [k, fold(f, given?.[k])]));
const known = (list, id, d) => (list.some(q => q[0] === id) ? id : d);
export function normalise(data) {
  const doc = fold(DOC, data?.doc), dials = mergeDials(DIALS, data?.dials);
  doc.pattern = known(PATTERNS, doc.pattern, DOC.pattern); doc.motion = known(MOTIONS, doc.motion, DOC.motion);
  if (!FORMATS[dials.canvas.format]) dials.canvas.format = 'square';
  return { doc, dials };
}
/* the flat form the engine draws */
export const design = ({ doc, dials: v }) => ({
  ...doc, shape: v.shape.shape, fluidity: v.shape.fluidity, size: v.shape.dotSize, amount: v.shape.amount, links: v.shape.connected,
  strength: v.motion.strength, loop: v.motion.loopSeconds, style: v.look.style, line: v.look.lineThickness, color: v.look.pattern, background: v.look.background, format: v.canvas.format,
});

export function surprise() {
  const any = l => l[(Math.random() * l.length) | 0], between = (a, b) => Math.round(a + Math.random() * (b - a)), [background, pattern] = any(COLOURS);
  return {
    doc: { pattern: any(PATTERNS)[0], motion: any(MOTIONS.slice(1))[0], seed: (Math.random() * 1e9) | 0 },
    dials: {
      shape: { shape: any(SHAPES.slice(0, -1))[0], fluidity: between(32, 70), dotSize: between(30, 65), amount: between(7, 14), connected: any([100, 100, 85]) },
      look: { style: Math.random() < .75 ? 'fill' : 'outline', pattern, background },
    },
  };
}
export { HAS_SHAPES };
