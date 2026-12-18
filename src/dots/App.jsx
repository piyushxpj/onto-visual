import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { DialRoot, useDialKitController } from 'dialkit';
import 'dialkit/styles.css';
import { motion, AnimatePresence } from 'motion/react';
import * as D from './engine';
import { Presets, thumbnail, unflatten } from '../presets';

/* ─────────────────────────────────────────────────────────
 * MOTION STORYBOARD
 *  everything on the canvas      instant: sliders, painting and shuffles are 1:1
 *  copy button                   label swaps with 2px blur crossfade, 200ms
 *  code sheet                    scale .96 → 1 + fade, 200ms in / 150ms out
 * ───────────────────────────────────────────────────────── */
const EASE_OUT = [0.19, 1, 0.22, 1]; // --ease-out-expo (Agentic motion token)
const IN = { duration: 0.3, ease: EASE_OUT }, OUT = { duration: 0.15, ease: EASE_OUT };

const PATTERNS = [['blobs', 'Blobs'], ['rings', 'Rings'], ['bars', 'Bars'], ['text', 'Text'], ['shape', 'Shape'], ['scatter', 'Scatter'], ['image', 'Image'], ['paint', 'Paint']];
const RANDOM = new Set(['blobs', 'bars', 'scatter', 'rings']);
const HELP = {
  blobs: 'Organic clusters from smooth noise. Amount sets how much of the grid fills.',
  rings: 'Concentric rings or a spiral. Spacing and Thickness are in cells; Wobble bends the bands, Gaps breaks them into arcs.',
  bars: 'Columns of dots hanging, standing or dripping from both edges.',
  text: 'Your words, drawn in dots. Use | for a line break, e.g. DOT|FIELD.',
  shape: 'A single shape: circle, ring, diamond, heart, star, cross or wave.',
  scatter: 'Random dots, then smoothed into cave-like clusters.',
  image: 'Dark areas of the image become dots. Upload your own, or use the sample.',
  paint: 'Start empty or full and paint by hand.',
};
const FONTS = ['Inter', 'Archivo', 'Archivo Black', 'Space Grotesk', 'DM Sans', 'IBM Plex Mono', 'DM Serif Display', 'Rubik Mono One'];
const SINGLE = new Set(['Archivo Black', 'DM Serif Display', 'Rubik Mono One']);
const fontLinks = {};
function loadFont(name, weight) {
  if (!fontLinks[name]) fontLinks[name] = new Promise(res => {
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}${SINGLE.has(name) ? '' : ':wght@400;700;900'}&display=swap`;
    l.onload = l.onerror = res; document.head.appendChild(l);
  });
  return fontLinks[name].then(() => document.fonts.load(`${weight} 60px "${name}"`)).catch(() => {});
}

const PATTERN_CFG = {
  blobs: { amount: [0.5, 0, 1, 0.01], scale: [3, 0.5, 12, 0.1], detail: [2, 1, 5, 1], stretch: [1, 0.3, 4, 0.05] },
  rings: {
    form: { type: 'select', options: [{ value: 'spiral', label: 'Spiral' }, { value: 'rings', label: 'Concentric rings' }], default: 'spiral' },
    arms: [1, 1, 8, 1], spacing: [4, 2, 20, 0.5], thickness: [2, 0.5, 12, 0.5], innerGap: [0, 0, 30, 0.5],
    centerX: [0.5, -0.5, 1.5, 0.01], centerY: [0.5, -0.5, 1.5, 0.01],
    wobble: [0.15, 0, 1, 0.01], wobbleScale: [1, 0.2, 6, 0.1], gaps: [0.2, 0, 1, 0.01], gapScale: [1.5, 0.3, 6, 0.1],
  },
  bars: {
    anchor: { type: 'select', options: [{ value: 'drips', label: 'Both edges' }, { value: 'top', label: 'Hanging' }, { value: 'bottom', label: 'Standing' }, { value: 'middle', label: 'Centred' }], default: 'drips' },
    barWidth: [2, 1, 8, 1], minLength: [0.2, 0, 1, 0.01], maxLength: [0.85, 0, 1, 0.01], gaps: [0.15, 0, 0.9, 0.01], ragged: [0.6, 0, 3, 0.1],
  },
  text: { text: { type: 'text', default: 'DOTS', placeholder: 'Use | for a new line' }, font: { type: 'select', options: FONTS, default: 'Archivo Black' }, weight: { type: 'select', options: ['400', '700', '900'], default: '900' }, fit: [0.92, 0.3, 1, 0.01] },
  shape: { shape: { type: 'select', options: D.SHAPE_NAMES, default: 'heart' }, size: [0.9, 0.2, 1.2, 0.01], thickness: [0.4, 0.05, 1, 0.01], points: [5, 3, 12, 1] },
  scatter: { density: [0.48, 0, 1, 0.01], smoothing: [4, 0, 8, 1] },
  image: { threshold: [0.5, 0, 1, 0.01], contrast: [1.3, 0.2, 4, 0.05] },
  paint: { start: { type: 'select', options: [{ value: 'empty', label: 'Empty' }, { value: 'full', label: 'Full' }], default: 'empty' } },
};
/* Variation sits under every pattern: Ragged chews into the edges, Dropout knocks out cells anywhere */
const VARIATION = { ragged: [0, 0, 1, 0.01], dropout: [0, 0, 0.9, 0.01] };
const PCFG = Object.fromEntries(Object.entries(PATTERN_CFG).map(([k, v]) => [k, { [k]: v, variation: VARIATION }]));
const defaults = cfg => Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v && typeof v === 'object' ? v.default : v]));

const PALETTES = {
  Mist: { background: '#C9CDC5', dots: '#FFFFFF', outline: '#FFFFFF', style: 'fill' },
  Ink: { background: '#0E0E0E', dots: '#F4F2EE', outline: '#F4F2EE', style: 'fill' },
  Paper: { background: '#ECE9E5', dots: '#111111', outline: '#111111', style: 'fill' },
  'Paper line': { background: '#ECE9E5', dots: '#ECE9E5', outline: '#111111', style: 'outline' },
  Cobalt: { background: '#FFFFFF', dots: '#1F3CFF', outline: '#1F3CFF', style: 'fill' },
  Tomato: { background: '#F4EFE6', dots: '#E5462B', outline: '#E5462B', style: 'fill' },
  Moss: { background: '#D9DED2', dots: '#2F4A3A', outline: '#2F4A3A', style: 'fill' },
};
const SIZE_EXTRA = {
  gradient: { angle: [90, 0, 360, 1] },
  noise: { noiseScale: [3, 0.5, 12, 0.1] },
  edge: { edgeDepth: [3, 1, 12, 1] },
};
const styleConfig = mode => ({
  grid: { columns: [44, 4, 100, 1], rows: [26, 4, 70, 1], pitch: [22, 8, 60, 1], layout: { type: 'select', options: [{ value: 'square', label: 'Square' }, { value: 'hex', label: 'Hex (offset rows)' }], default: 'square' } },
  dots: {
    shape: { type: 'select', options: ['circle', 'square', 'diamond'], default: 'circle' },
    size: [0.56, 0.2, 0.9, 0.01],
    hole: { type: 'select', options: ['circle', 'square', 'diamond', 'none'], default: 'circle' },
    holeSize: [0.6, 0.1, 0.95, 0.01],
    corner: [0.35, 0, 1, 0.01],
    holeCorner: [0.35, 0, 1, 0.01],
    rotate: [0, -45, 45, 1],
    rotateJitter: [0, 0, 45, 1],
    jitter: [0, 0, 0.4, 0.01],
    connect: true,
    join: { type: 'select', options: [{ value: 'straight', label: 'Straight bridges' }, { value: 'smooth', label: 'Smooth (goo)' }], default: 'straight' },
    goo: [0.35, 0.05, 1.5, 0.01],
    bridgeWidth: [0.72, 0.1, 1, 0.01],
    fillGaps: true,
    stray: [0, 0, 0.6, 0.01],
    straySize: [0.4, 0.1, 1, 0.01],
  },
  sizing: {
    mode: { type: 'select', options: [{ value: 'same', label: 'Same size' }, { value: 'random', label: 'Random' }, { value: 'gradient', label: 'Gradient' }, { value: 'radial', label: 'Radial' }, { value: 'noise', label: 'Noise' }, { value: 'edge', label: 'Grow inward' }, { value: 'image', label: 'Image (halftone)' }], default: 'same' },
    smallest: [0.35, 0.05, 1, 0.01],
    vary: { type: 'select', options: [{ value: 'both', label: 'Dot and hole' }, { value: 'dot', label: 'Dot only' }, { value: 'hole', label: 'Hole only' }], default: 'both' },
    ...(SIZE_EXTRA[mode] || {}),
  },
  colour: {
    palette: { type: 'select', options: [...Object.keys(PALETTES), 'Custom'], default: 'Mist' },
    style: { type: 'select', options: [{ value: 'fill', label: 'Filled' }, { value: 'outline', label: 'Outline' }], default: 'fill' },
    background: { type: 'color', default: '#C9CDC5' }, dots: { type: 'color', default: '#FFFFFF' }, outline: { type: 'color', default: '#FFFFFF' },
    outlineWidth: [1.5, 0.25, 8, 0.25],
  },
  backdrop: {
    _collapsed: true, show: false, colour: { type: 'color', default: '#5E9B55' },
    coverage: [0.35, 0, 1, 0.01], scale: [1.5, 0.3, 8, 0.1], gradient: [0.4, 0, 1, 0.01], angle: [135, 0, 360, 1],
    grain: [3, 1, 12, 1], roughness: [0.8, 0, 2, 0.01],
  },
  export: { _collapsed: true, background: true, mergeIntoOneShape: true },
});
const STYLE_CFG = Object.fromEntries(['same', 'random', 'gradient', 'radial', 'noise', 'edge', 'image'].map(m => [m, styleConfig(m)]));
const SHORTCUTS = { 'dots.size': { key: 'd', interaction: 'drag' }, 'dots.holeSize': { key: 'h', interaction: 'drag' }, 'grid.pitch': { key: 'p', interaction: 'drag' } };
const STYLE_OPTS = { id: 'dots-style', persist: { key: 'dot-field-style-v3' }, shortcuts: SHORTCUTS };

/* one-click starting point: a white perforated goo shape in concentric bands, over a photo */
const GOO_LOOK = {
  pattern: { rings: { form: 'rings', arms: 1, spacing: 8.5, thickness: 4.2, innerGap: 3, centerX: 0.42, centerY: 0.48, wobble: 0.08, wobbleScale: 1, gaps: 0.2, gapScale: 1.2 }, variation: { ragged: 0.25, dropout: 0 } },
  style: {
    grid: { columns: 34, rows: 40, pitch: 22, layout: 'hex' },
    dots: { shape: 'circle', size: 0.7, hole: 'circle', holeSize: 0.3, connect: true, join: 'smooth', goo: 0.4, fillGaps: true, stray: 0.06, straySize: 0.45, rotate: 0, rotateJitter: 0, jitter: 0 },
    sizing: { mode: 'same' },
    colour: { palette: 'Custom', style: 'fill', background: '#3E6B35', dots: '#FFFFFF', outline: '#FFFFFF' },
    backdrop: { show: false },
  },
};

/* one-click starting point: dark square tiles on a spiral, ragged, over a grainy blob */
const SPIRAL_TILES = {
  pattern: { rings: { form: 'spiral', arms: 1, spacing: 5, thickness: 3, innerGap: 2, centerX: 0.55, centerY: 0.5, wobble: 0.12, wobbleScale: 1.2, gaps: 0.12, gapScale: 1.6 }, variation: { ragged: 0.3, dropout: 0.02 } },
  style: {
    grid: { columns: 64, rows: 46, pitch: 14, layout: 'square' },
    dots: { shape: 'square', size: 0.4, hole: 'none', corner: 0.15, rotate: 0, rotateJitter: 0, jitter: 0, connect: false },
    sizing: { mode: 'same' },
    colour: { palette: 'Custom', style: 'fill', background: '#F2E34B', dots: '#1C2A22', outline: '#1C2A22' },
    backdrop: { show: true, colour: '#5E9B55', coverage: 0.38, scale: 1.4, gradient: 0.5, angle: 135, grain: 3, roughness: 0.6 },
  },
};
const PATTERN_OPTS = { id: 'dots-pattern' };

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or unavailable */ } },
};
const sameColours = (v, p) => p && ['background', 'dots', 'outline', 'style'].every(k => String(v[k]).toLowerCase() === String(p[k]).toLowerCase());

/* procedural sample so the Image pattern works before anything is uploaded */
function sampleImage() {
  const c = document.createElement('canvas'); c.width = 480; c.height = 300; const g = c.getContext('2d');
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 480, 300);
  const grd = g.createRadialGradient(170, 140, 10, 170, 140, 150); grd.addColorStop(0, '#111'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 480, 300);
  g.strokeStyle = '#222'; g.lineCap = 'round';
  [[300, 320, 420, -20, 34], [360, 320, 470, 40, 22], [250, 320, 300, 120, 16]].forEach(([a, b, c2, d, w]) => { g.lineWidth = w; g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c2) / 2 + 40, (b + d) / 2, c2, d); g.stroke(); });
  return c.toDataURL('image/png');
}

export default function App({ nav }) {
  const [doc, setDoc] = useState(() => ({ pattern: 'blobs', seed: 11, invert: false, showPhoto: true, ...store.get('dot-field-doc', {}) }));
  const pat = useDialKitController('Pattern', PCFG[doc.pattern], PATTERN_OPTS);
  const [sizeMode, setSizeMode] = useState('same');
  const sty = useDialKitController('Style', STYLE_CFG[sizeMode], STYLE_OPTS);
  const v = sty.values;
  useEffect(() => { if (v.sizing.mode !== sizeMode) setSizeMode(v.sizing.mode); }, [v.sizing.mode]);

  const po = { ...defaults(PATTERN_CFG[doc.pattern]), ...(pat.values[doc.pattern] || {}), ...defaults(VARIATION), ...(pat.values.variation || {}) };
  const st = {
    cols: v.grid.columns, rows: v.grid.rows, pitch: v.grid.pitch, layout: v.grid.layout,
    dot: v.dots.shape, dotSize: v.dots.size, hole: v.dots.hole, holeSize: v.dots.holeSize, corner: v.dots.corner,
    holeCorner: v.dots.holeCorner, rotate: v.dots.rotate, rotateJitter: v.dots.rotateJitter, jitter: v.dots.jitter, seed: doc.seed,
    bridges: v.dots.connect, bridgeWidth: v.dots.bridgeWidth, fillGaps: v.dots.fillGaps, join: v.dots.join, goo: v.dots.goo, stray: v.dots.stray, straySize: v.dots.straySize,
    sizeMode: v.sizing.mode, minSize: v.sizing.smallest, vary: v.sizing.vary,
    angle: v.sizing.angle ?? 90, sizeNoise: v.sizing.noiseScale ?? 3, edgeDepth: v.sizing.edgeDepth ?? 3,
  };
  const C = v.colour;

  /* palette select writes colours; hand edits flip it to Custom */
  const lastPal = useRef(C.palette);
  useEffect(() => {
    if (C.palette !== lastPal.current) { lastPal.current = C.palette; if (PALETTES[C.palette]) sty.setValues({ colour: PALETTES[C.palette] }); return; }
    if (C.palette !== 'Custom' && !sameColours(C, PALETTES[C.palette])) { lastPal.current = 'Custom'; sty.setValues({ colour: { palette: 'Custom' } }); }
  }, [C.palette, C.background, C.dots, C.outline, C.style]);

  /* ---------- image ---------- */
  const [img, setImg] = useState(null);
  const [userImage, setUserImage] = useState(() => store.get('dot-field-image', null));
  useEffect(() => {
    const src = userImage || sampleImage(), im = new Image();
    im.onload = () => setImg(im); im.src = src;
  }, [userImage]);
  const fileRef = useRef(null);
  const onFile = e => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader(); r.onload = () => { setUserImage(r.result); store.set('dot-field-image', r.result); }; r.readAsDataURL(f);
    e.target.value = '';
  };

  /* ---------- fonts for the text pattern ---------- */
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => { if (doc.pattern !== 'text') return; let live = true; loadFont(po.font, po.weight).then(() => live && setFontTick(t => t + 1)); return () => { live = false; }; }, [doc.pattern, po.font, po.weight]);

  /* ---------- pipeline: grid → mask → sizes → geometry ---------- */
  const grid = useMemo(() => D.makeGrid({ cols: st.cols, rows: st.rows, pitch: st.pitch, layout: st.layout }), [st.cols, st.rows, st.pitch, st.layout]);
  const aspect = grid.width / Math.max(1, grid.height);
  const textS = useMemo(() => (doc.pattern === 'text' ? D.rasterText(String(po.text).replace(/\|/g, '\n'), po.font, po.weight, po.fit, aspect) : null), [doc.pattern, po.text, po.font, po.weight, po.fit, aspect, fontTick]);
  const imageS = useMemo(() => (img ? D.rasterImage(img, aspect) : null), [img, aspect]);
  const samplers = { text: textS, image: imageS };
  const gridKey = `${doc.pattern}:${st.cols}x${st.rows}:${st.layout}`; // painted touch-ups belong to one pattern on one grid

  const [edits, setEdits] = useState(() => store.get('dot-field-edits', { key: '', cells: {} }));
  const NO_EDITS = useMemo(() => ({}), [gridKey]);
  const liveEdits = edits.key === gridKey ? edits.cells : NO_EDITS;
  const engineP = doc.pattern === 'paint' ? 'fill' : doc.pattern;
  const mask = useMemo(() => {
    const m = D.makeMask(grid, engineP, { ...po, invert: doc.invert }, doc.seed, samplers);
    for (const k in liveEdits) m[+k] = liveEdits[k];
    return m;
  }, [grid, engineP, JSON.stringify(po), doc.invert, doc.seed, textS, imageS, liveEdits]);
  const sizes = useMemo(() => D.makeSizes(grid, mask, st, doc.seed, samplers), [grid, mask, st.sizeMode, st.minSize, st.angle, st.sizeNoise, st.edgeDepth, doc.seed, imageS]);
  const geo = useMemo(() => D.geometry(grid, mask, sizes, st), [grid, mask, sizes, st.dot, st.dotSize, st.hole, st.holeSize, st.corner, st.holeCorner, st.rotate, st.rotateJitter, st.jitter, st.seed, st.bridges, st.bridgeWidth, st.fillGaps, st.join, st.goo, st.stray, st.straySize, st.vary]);
  const B = v.backdrop, bdW = Math.ceil(grid.width + 2 * st.pitch), bdH = Math.ceil(grid.height + 2 * st.pitch);
  const backD = useMemo(() => (B.show ? D.backdrop(bdW, bdH, B, doc.seed) : ''), [B.show, B.coverage, B.scale, B.gradient, B.angle, B.grain, B.roughness, bdW, bdH, doc.seed]);

  /* merged outline, computed in the background so Copy is instant */
  const geoKey = useMemo(() => Math.random(), [geo]);
  const [merged, setMerged] = useState({ key: null, d: '' });
  const mergeJob = useRef(null);
  const runMerge = (g, key) => {
    mergeJob.current?.ctrl.abort();
    const ctrl = new AbortController(), job = { ctrl, key, done: D.unite(g, ctrl.signal).then(d => { if (d != null && !ctrl.signal.aborted) setMerged({ key, d }); return d; }) };
    mergeJob.current = job; return job;
  };
  useEffect(() => { const t = setTimeout(() => runMerge(geo, geoKey), 250); return () => clearTimeout(t); }, [geoKey]);

  useEffect(() => { store.set('dot-field-doc', doc); }, [doc]);
  useEffect(() => { store.set('dot-field-edits', edits); }, [edits]);

  /* ---------- painting ---------- */
  const svg = useRef(null), paint = useRef(null), hist = useRef([]), redo = useRef([]);
  const [hover, setHover] = useState(-1);
  const pt = ev => { const p = svg.current.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.current.getScreenCTM().inverse()); };
  const setCells = (ids, val) => setEdits(e => { const cells = { ...(e.key === gridKey ? e.cells : {}) }; for (const i of ids) cells[i] = val; return { key: gridKey, cells }; });
  const onDown = ev => {
    const p = pt(ev), i = grid.nearest(p.x, p.y); if (i < 0 || paint.current) return;
    hist.current.push(JSON.stringify(edits)); redo.current = [];
    const val = ev.altKey || ev.shiftKey ? 0 : mask[i] ? 0 : 1;
    paint.current = { val, last: i, at: p, pid: ev.pointerId }; svg.current.setPointerCapture(ev.pointerId); setCells([i], val);
  };
  const onMove = ev => {
    const p = pt(ev), i = grid.nearest(p.x, p.y);
    if (!paint.current) { setHover(i); return; }
    if (ev.pointerId !== paint.current.pid) return;
    /* walk the segment since the last event so fast strokes leave no gaps */
    const a = paint.current.at, steps = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / (st.pitch * 0.4)), ids = new Set();
    for (let k = 1; k <= steps; k++) { const j = grid.nearest(a.x + (p.x - a.x) * k / steps, a.y + (p.y - a.y) * k / steps); if (j >= 0) ids.add(j); }
    paint.current.at = p;
    if (!ids.size || (ids.size === 1 && ids.has(paint.current.last))) return;
    paint.current.last = i; setCells(ids, paint.current.val);
  };
  const onUp = ev => { if (paint.current && ev.pointerId === paint.current.pid) paint.current = null; };
  const undo = (back = true) => {
    const from = back ? hist.current : redo.current, to = back ? redo.current : hist.current;
    if (!from.length) return; to.push(JSON.stringify(edits)); setEdits(JSON.parse(from.pop()));
  };
  /* Reset everything: pattern, seed, every dial, palette and painted dots. Kept: an uploaded image.
   * Two clicks: the first arms the button for 3s so a stray click can't wipe the work. */
  const [armed, setArmed] = useState(false), armTimer = useRef(0), patReset = useRef(false);
  const resetAll = () => {
    if (!armed) { setArmed(true); clearTimeout(armTimer.current); armTimer.current = setTimeout(() => setArmed(false), 3000); return; }
    clearTimeout(armTimer.current); setArmed(false);
    hist.current = []; redo.current = [];
    setEdits({ key: '', cells: {} });
    setDoc(d => ({ pattern: 'blobs', seed: 11, invert: false, showPhoto: true, _reset: (d._reset || 0) + 1 }));
    sty.resetValues(); pat.resetValues(); patReset.current = true;
  };
  useEffect(() => { if (patReset.current) { patReset.current = false; pat.resetValues(); } }, [doc._reset]);
  /* preset: switch pattern first, then fill the pattern dials once its controller is registered */
  const presetPending = useRef(false);
  const lookRef = useRef(SPIRAL_TILES);
  const loadLook = look => {
    lookRef.current = look; sty.setValues(look.style); presetPending.current = true;
    setDoc(d => ({ ...d, pattern: 'rings', invert: false, showPhoto: true, _preset: (d._preset || 0) + 1 }));
  };
  const loadSpiralTiles = () => loadLook(SPIRAL_TILES);
  useEffect(() => { if (presetPending.current && doc.pattern === 'rings') { presetPending.current = false; pat.setValues(lookRef.current.pattern); } }, [doc._preset, doc.pattern]);
  /* ---------- presets: pattern, every dial and the painted dots ---------- */
  const capture = () => ({
    doc: { pattern: doc.pattern, seed: doc.seed, invert: !!doc.invert, showPhoto: doc.showPhoto !== false },
    pattern: pat.values, style: sty.values, edits,
  });
  const pendingLoad = useRef(null);
  const loadPreset = data => {
    pendingLoad.current = data;
    setSizeMode(data.style?.sizing?.mode || 'same');
    setDoc(d => ({ ...d, ...data.doc, _load: (d._load || 0) + 1 }));
  };
  useEffect(() => {
    const data = pendingLoad.current; if (!data) return; pendingLoad.current = null;
    setTimeout(() => { // after the dial panels switch to the preset's pattern and size mode
      sty.setValues(data.style); pat.setValues(data.pattern);
      hist.current.push(JSON.stringify(edits)); redo.current = [];
      setEdits(data.edits || { key: '', cells: {} });
    }, 0);
  }, [doc._load]);
  const migrate = () => (store.get('dot-field-style-v3', {})?.presets || []).map(p => ({ name: p.name, data: { ...capture(), style: { ...sty.values, ...unflatten(p.values) } } }));
  const clearEdits = () => { hist.current.push(JSON.stringify(edits)); setEdits({ key: gridKey, cells: {} }); };
  const editCount = Object.keys(liveEdits).length;

  /* ---------- export ---------- */
  const [copied, setCopied] = useState(''), [code, setCode] = useState(null);
  async function buildSVG() {
    const m = Math.round(st.pitch), W = Math.ceil(grid.width + 2 * m), H = Math.ceil(grid.height + 2 * m), ex = v.export;
    const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">`, `<g id="Dot field">`];
    if (ex.background) o.push(`<rect id="Background" width="${W}" height="${H}" fill="${C.background}"/>`);
    if (backD) o.push(`<path id="Grain" d="${backD}" fill="${B.colour}"/>`);
    const paintAttr = C.style === 'outline' ? `fill="none" stroke="${C.outline}" stroke-width="${C.outlineWidth}" stroke-linejoin="round"` : `fill="${C.dots}"`;
    if (ex.mergeIntoOneShape || C.style === 'outline') {
      let d = merged.key === geoKey ? merged.d : null;
      if (d == null) d = await (mergeJob.current?.key === geoKey ? mergeJob.current : runMerge(geo, geoKey)).done;
      o.push(`<path id="Dots" transform="translate(${m} ${m})" fill-rule="evenodd" d="${d} ${geo.holes.join('')}" ${paintAttr}/>`);
    } else {
      o.push(`<g id="Dots" transform="translate(${m} ${m})">`);
      geo.perCell.forEach(([d, h]) => o.push(`<path fill-rule="evenodd" d="${d}${h}" ${paintAttr}/>`));
      if (geo.bridges.length || geo.fills.length) o.push(`<path id="Joins" d="${geo.bridges.join('')}${geo.fills.join('')}" ${paintAttr}/>`);
      o.push(`</g>`);
    }
    o.push(`</g>`, `</svg>`);
    return o.join('\n');
  }
  const copySVG = async () => {
    setCopied('busy');
    const s = await buildSVG();
    try { await navigator.clipboard.writeText(s); setCopied('done'); setTimeout(() => setCopied(''), 1600); }
    catch { setCopied(''); setCode(s); }
  };
  const viewSVG = async () => setCode(await buildSVG());

  useEffect(() => {
    const onKey = e => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(!e.shiftKey); }
      if (e.key === 'Escape') setCode(null);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  /* ---------- render ---------- */
  const m = st.pitch, vb = [-m, -m, grid.width + 2 * m, grid.height + 2 * m];
  const outerD = geo.outer.join('') + geo.bridges.join('') + geo.fills.join('');
  const holesD = geo.holes.join('');
  const photo = doc.showPhoto && userImage;
  const label = copied === 'busy' ? 'Merging dots…' : copied === 'done' ? 'Copied — paste in Figma' : 'Copy SVG for Figma';

  return (
    <div className="app">
      <header>
        <div className="logo">{nav ?? <><Mark />Dot field</>}</div>
        <button className={armed ? 'danger' : ''} onClick={resetAll} onBlur={() => setArmed(false)} aria-label="Reset all settings">{armed ? 'Click again to reset' : 'Reset'}</button>
        <button className="opt" onClick={() => undo(true)}>Undo</button>
        <button className="opt" onClick={viewSVG}>View SVG</button>
        <button className="pri copy" onClick={copySVG} disabled={copied === 'busy'}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={label} initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }} transition={{ duration: 0.2, ease: EASE_OUT }}>{label}</motion.span>
          </AnimatePresence>
        </button>
      </header>
      <main>
        <aside>
          <section className="top">
            <div className="seg" role="tablist" aria-label="Pattern">
              {PATTERNS.map(([k, t]) => (
                <button key={k} role="tab" aria-selected={doc.pattern === k} className={doc.pattern === k ? 'on' : ''} onClick={() => setDoc(d => ({ ...d, pattern: k }))}>
                  {doc.pattern === k && <motion.span layoutId="pat" className="pill" transition={{ type: 'spring', visualDuration: 0.25, bounce: 0 }} />}
                  <span className="lbl">{t}</span>
                </button>
              ))}
            </div>
            <p className="help">{HELP[doc.pattern]}</p>
            <div className="acts">
              {(RANDOM.has(doc.pattern) || ['random', 'noise'].includes(st.sizeMode)) && <button onClick={() => setDoc(d => ({ ...d, seed: (Math.random() * 1e9) | 0 }))}>Shuffle</button>}
              <button onClick={() => loadLook(GOO_LOOK)} title="White perforated goo shape in rings; upload a photo to put behind it">Goo cutout look</button>
              <button onClick={loadSpiralTiles} title="Square tiles on a ragged spiral over a grainy blob">Spiral tiles look</button>
              <button className={doc.invert ? 'on' : ''} aria-pressed={doc.invert} onClick={() => setDoc(d => ({ ...d, invert: !d.invert }))}>Invert</button>
              {(doc.pattern === 'image' || st.sizeMode === 'image' || userImage) && <button onClick={() => fileRef.current.click()}>{userImage ? 'Replace image' : 'Upload image'}</button>}
              {userImage && <button className={doc.showPhoto ? 'on' : ''} aria-pressed={doc.showPhoto} onClick={() => setDoc(d => ({ ...d, showPhoto: !d.showPhoto }))}>Photo behind</button>}
              {userImage && <button onClick={() => { setUserImage(null); store.set('dot-field-image', null); }}>Remove image</button>}
              {editCount > 0 && <button onClick={clearEdits}>Clear {editCount} painted</button>}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
            </div>
          </section>
          <Presets storeKey="studio-presets-dots" tool="dot-field" capture={capture} load={loadPreset} thumb={() => thumbnail(svg.current, C.background)} migrate={migrate} />
          <Dials />
        </aside>

        <div className="stage" style={{ backgroundColor: C.background }}>
          <svg ref={svg} className="dotsvg" viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setHover(-1)}>
            {photo && <image href={userImage} x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} preserveAspectRatio="xMidYMid slice" />}
            {backD && <path d={backD} fill={B.colour} transform={`translate(${-m} ${-m})`} shapeRendering="crispEdges" />}
            {C.style === 'fill' ? (
              <>
                <defs><mask id="holes" maskUnits="userSpaceOnUse" x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]}>
                  <path d={outerD} fill="#fff" /><path d={holesD} fill="#000" />
                </mask></defs>
                <rect x={vb[0]} y={vb[1]} width={vb[2]} height={vb[3]} fill={C.dots} mask="url(#holes)" />
              </>
            ) : (
              <path d={merged.d + ' ' + holesD} fillRule="evenodd" fill="none" stroke={C.outline} strokeWidth={C.outlineWidth} strokeLinejoin="round" opacity={merged.key === geoKey ? 1 : 0.45} />
            )}
            {hover >= 0 && <circle className="hovercell" cx={grid.cells[hover].x} cy={grid.cells[hover].y} r={st.pitch * 0.5} strokeWidth={Math.max(1, st.pitch / 14)} />}
          </svg>
          <div className="stat">{st.cols} × {st.rows} {st.layout === 'hex' ? 'hex ' : ''}grid · {geo.count} dots{editCount ? ` · ${editCount} painted` : ''}</div>
          <div className="hint"><span>Click or drag to paint dots on and off</span><span>Shift-drag erases</span><span>Hold D, H or P and drag to tune size, hole, spacing</span></div>
        </div>
      </main>

      <AnimatePresence>
        {code != null && (
          <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: IN }} exit={{ opacity: 0, transition: OUT }} onPointerDown={e => e.target === e.currentTarget && setCode(null)}>
            <motion.div className="sheet" role="dialog" aria-label="SVG code" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1, transition: IN }} exit={{ opacity: 0, scale: 0.98, transition: OUT }}>
              <h2>SVG code</h2>
              <textarea readOnly value={code} spellCheck={false} onFocus={e => e.target.select()} autoFocus />
              <div className="acts"><button className="pri" onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied('done'); setTimeout(() => setCopied(''), 1600); } catch { /* select-all fallback stays */ } }}>Copy</button><button onClick={() => setCode(null)}>Close</button></div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const Dials = memo(function Dials() {
  return <div className="dials"><DialRoot mode="inline" productionEnabled theme="light" /></div>;
});

function Mark() {
  return (
    <svg viewBox="0 0 44 26" aria-hidden="true" className="mark">
      {[[6, 7], [18, 7], [30, 7], [18, 19], [30, 19]].map(([x, y]) => <circle key={x + "," + y} cx={x} cy={y} r="4.2" fill="none" stroke="currentColor" strokeWidth="3.2" />)}
    </svg>
  );
}
