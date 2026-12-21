import * as D from './engine';

/* ---------- Dot field settings ----------
 * Only the controls that change a design a lot are shown as dials. The finer values older
 * versions exposed still exist (HIDDEN_*), so saved presets keep looking exactly as they did. */

export const FONTS = ['Inter', 'Archivo', 'Archivo Black', 'Space Grotesk', 'DM Sans', 'IBM Plex Mono', 'DM Serif Display', 'Rubik Mono One'];
const opts = (def, list) => ({ type: 'select', options: list.map(([value, label]) => ({ value, label })), default: def });

export const PATTERN_CFG = {
  blobs: { amount: [0.5, 0, 1, 0.01], scale: [3, 0.5, 12, 0.1] },
  rings: { form: opts('spiral', [['spiral', 'Spiral'], ['rings', 'Concentric rings']]), spacing: [6, 2, 20, 0.5], thickness: [3, 0.5, 12, 0.5], wobble: [0.15, 0, 1, 0.01], gaps: [0.2, 0, 1, 0.01] },
  bars: { anchor: opts('drips', [['drips', 'Both edges'], ['top', 'Hanging'], ['bottom', 'Standing'], ['middle', 'Centred']]), barWidth: [2, 1, 8, 1], maxLength: [0.85, 0, 1, 0.01], gaps: [0.15, 0, 0.9, 0.01] },
  text: { text: { type: 'text', default: 'DOTS', placeholder: 'Use | for a new line' }, font: { type: 'select', options: FONTS, default: 'Archivo Black' }, fit: [0.92, 0.3, 1, 0.01] },
  shape: { shape: { type: 'select', options: D.SHAPE_NAMES, default: 'heart' }, size: [0.9, 0.2, 1.2, 0.01], thickness: [0.4, 0.05, 1, 0.01] },
  scatter: { density: [0.48, 0, 1, 0.01], smoothing: [4, 0, 8, 1] },
  image: { threshold: [0.5, 0, 1, 0.01], contrast: [1.3, 0.2, 4, 0.05] },
  paint: { start: opts('empty', [['empty', 'Empty'], ['full', 'Full']]) },
};
const HIDDEN_PATTERN = {
  blobs: { detail: 2, stretch: 1 },
  rings: { arms: 1, innerGap: 0, centerX: 0.5, centerY: 0.5, wobbleScale: 1, gapScale: 1.5 },
  bars: { minLength: 0.2, ragged: 0.6 },
  text: { weight: '900' }, shape: { points: 5 }, scatter: {}, image: {}, paint: {},
};
const VARIATION = { ragged: [0, 0, 1, 0.01], dropout: [0, 0, 0.9, 0.01] };
export const PCFG = Object.fromEntries(Object.entries(PATTERN_CFG).map(([k, v]) => [k, { [k]: v, variation: VARIATION }]));

export const PALETTES = {
  Blue: { background: '#2D62EA', dots: '#FFFFFF', style: 'fill' },
  Mist: { background: '#C9CDC5', dots: '#FFFFFF', style: 'fill' },
  Ink: { background: '#0E0E0E', dots: '#F4F2EE', style: 'fill' },
  Paper: { background: '#ECE9E5', dots: '#111111', style: 'fill' },
  'Paper line': { background: '#ECE9E5', dots: '#111111', style: 'outline' },
  Cobalt: { background: '#FFFFFF', dots: '#1F3CFF', style: 'fill' },
  Tomato: { background: '#F4EFE6', dots: '#E5462B', style: 'fill' },
  Moss: { background: '#D9DED2', dots: '#2F4A3A', style: 'fill' },
};

/* each way of joining dots shows only the controls that do something in it */
const JOINS = [['fluid', 'Fluid'], ['grid', 'Grid'], ['none', 'Separate']];
const SIZES = [['same', 'Same'], ['random', 'Random'], ['gradient', 'Gradient'], ['radial', 'Radial'], ['noise', 'Noise'], ['edge', 'Grow inward'], ['image', 'Image (halftone)']];
const LAYOUT = opts('square', [['square', 'Square'], ['hex', 'Hex (offset rows)']]);
const SHAPE = { type: 'select', options: ['circle', 'square', 'diamond'], default: 'circle' };
const DOTS = {
  fluid: {
    join: opts('fluid', JOINS), links: [0.7, 0, 1, 0.01], group: [2, 2, 12, 1], neck: [0.2, 0.05, 0.8, 0.01],
    size: [0.6, 0.2, 0.85, 0.01], layout: LAYOUT, sizes: opts('same', SIZES), smallest: [0.5, 0.05, 1, 0.01], hole: [0, 0, 0.95, 0.01],
  },
  grid: {
    join: opts('fluid', JOINS), layout: LAYOUT, shape: SHAPE, corner: [0.35, 0, 1, 0.01], bridge: [0.72, 0.1, 1, 0.01],
    size: [0.56, 0.2, 0.95, 0.01], sizes: opts('same', SIZES), smallest: [0.35, 0.05, 1, 0.01], hole: [0.6, 0, 0.95, 0.01],
  },
  none: {
    join: opts('fluid', JOINS), layout: LAYOUT, shape: SHAPE, corner: [0.35, 0, 1, 0.01],
    size: [0.42, 0.2, 0.95, 0.01], sizes: opts('same', SIZES), smallest: [0.35, 0.05, 1, 0.01], hole: [0, 0, 0.95, 0.01],
  },
};
const styleConfig = join => ({
  dots: DOTS[join],
  /* in Fluid one cell is one dot, so the field starts much coarser */
  field: join === 'fluid' ? { columns: [16, 3, 100, 1], rows: [11, 3, 70, 1] } : { columns: [44, 4, 100, 1], rows: [26, 4, 70, 1] },
  colour: {
    palette: { type: 'select', options: [...Object.keys(PALETTES), 'Custom'], default: 'Blue' },
    style: opts('fill', [['fill', 'Filled'], ['outline', 'Outline']]),
    background: { type: 'color', default: '#2D62EA' }, dots: { type: 'color', default: '#FFFFFF' }, outlineWidth: [1.5, 0.25, 8, 0.25],
  },
  backdrop: { _collapsed: true, show: false, colour: { type: 'color', default: '#5E9B55' }, coverage: [0.35, 0, 1, 0.01], grain: [3, 1, 12, 1] },
  export: { _collapsed: true, background: true },
});
export const STYLE_CFG = Object.fromEntries(Object.keys(DOTS).map(j => [j, styleConfig(j)]));
const HIDDEN_STYLE = {
  pitch: 22, holeShape: '', holeCorner: 0.35, rotate: 0, rotateJitter: 0, jitter: 0, fillGaps: true, vary: 'both',
  angle: 90, noiseScale: 3, edgeDepth: 3, bScale: 1.5, bGradient: 0.4, bAngle: 135, bRoughness: 0.8,
};

export const defaults = cfg => Object.fromEntries(Object.entries(cfg).filter(([k]) => k !== '_collapsed').map(([k, v]) => [k, Array.isArray(v) ? v[0] : v && typeof v === 'object' ? v.default : v]));
/* template keys only, in template order, taking the given value where there is one */
const fill = (tpl, given) => Object.fromEntries(Object.entries(tpl).map(([k, d]) => [k, given?.[k] ?? d]));

/* style saved before the controls were simplified (it has a "grid" folder) → today's shape */
function upgradeStyle(s) {
  const d = s.dots || {}, z = s.sizing || {}, c = s.colour || {}, b = s.backdrop || {};
  return {
    dots: { join: d.connect === false ? 'none' : 'grid', layout: s.grid.layout, shape: d.shape, corner: d.corner, bridge: d.bridgeWidth, size: d.size, sizes: z.mode, smallest: z.smallest, hole: d.hole === 'none' ? 0 : d.holeSize ?? 0.6 },
    field: { columns: s.grid.columns, rows: s.grid.rows },
    colour: { ...c, dots: c.style === 'outline' ? c.outline : c.dots },
    backdrop: b, export: s.export,
    hidden: {
      pitch: s.grid.pitch, holeShape: d.hole === 'none' ? '' : d.hole ?? 'circle', holeCorner: d.holeCorner ?? d.corner, rotate: d.rotate, rotateJitter: d.rotateJitter, jitter: d.jitter, fillGaps: d.fillGaps, vary: z.vary,
      angle: z.angle, noiseScale: z.noiseScale, edgeDepth: z.edgeDepth, bScale: b.scale, bGradient: b.gradient, bAngle: b.angle, bRoughness: b.roughness,
    },
  };
}
/* the first Fluid version packed random positions into a fine field; give its presets the matching dot count */
function upgradeFluid(s) {
  if (s.dots?.join !== 'fluid' || s.dots.spacing == null) return s;
  const { spacing, ...dots } = s.dots, per = v => Math.max(3, Math.round((v || 0) / spacing));
  return { ...s, dots, field: { columns: per(s.field?.columns ?? 44), rows: per(s.field?.rows ?? 26) } };
}
/* one complete, comparable form for any design: current, freshly saved, or from an older version */
export function normalise(data) {
  const pat = PATTERN_CFG[data.doc?.pattern] ? data.doc.pattern : 'blobs';
  const s = data.style?.grid ? upgradeStyle(data.style) : upgradeFluid(data.style || {}), join = DOTS[s.dots?.join] ? s.dots.join : 'fluid', cfg = STYLE_CFG[join];
  return {
    doc: { pattern: pat, seed: data.doc?.seed ?? 11, invert: !!data.doc?.invert, showPhoto: data.doc?.showPhoto !== false },
    pattern: { [pat]: fill({ ...defaults(PATTERN_CFG[pat]), ...HIDDEN_PATTERN[pat] }, data.pattern?.[pat]), variation: fill(defaults(VARIATION), data.pattern?.variation) },
    style: {
      dots: { ...fill(defaults(cfg.dots), s.dots), join }, field: fill(defaults(cfg.field), s.field), colour: fill(defaults(cfg.colour), s.colour),
      backdrop: fill(defaults(cfg.backdrop), s.backdrop), export: fill(defaults(cfg.export), s.export), hidden: fill(HIDDEN_STYLE, s.hidden),
    },
    edits: data.edits || { key: '', cells: {} },
  };
}

/* one-click starting point: dark square tiles on a spiral, ragged, over a grainy blob */
export const SPIRAL_TILES = {
  pattern: { rings: { form: 'spiral', spacing: 5, thickness: 3, wobble: 0.12, gaps: 0.12, innerGap: 2, centerX: 0.55, wobbleScale: 1.2, gapScale: 1.6 }, variation: { ragged: 0.3, dropout: 0.02 } },
  style: {
    dots: { join: 'none', layout: 'square', shape: 'square', size: 0.4, hole: 0, corner: 0.15, sizes: 'same' },
    field: { columns: 64, rows: 46 },
    colour: { palette: 'Custom', style: 'fill', background: '#F2E34B', dots: '#1C2A22' },
    backdrop: { show: true, colour: '#5E9B55', coverage: 0.38, grain: 3 },
    hidden: { pitch: 14, bScale: 1.4, bGradient: 0.5, bRoughness: 0.6 },
  },
};
