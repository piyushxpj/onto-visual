import { memo, useEffect, useReducer, useRef, useState } from 'react';
import { DialRoot, useDialKitController } from 'dialkit';
import 'dialkit/styles.css';
import { motion, AnimatePresence, useReducedMotion, animate } from 'motion/react';
import { cn } from 'cn';
import * as E from './engine';
import { toggleColorPicker } from './color-picker';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FieldDescription } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { Presets, thumbnail, unflatten } from './presets';
import { ColourSets } from './ColourSets';
import { nodeColours } from './colour-sets';
import { Choice, CodeDialog, CopyButton, Section, STAGE, Studio } from './ui';

/* ─────────────────────────────────────────────────────────
 * MOTION STORYBOARD
 *
 *  shuffle / reset    same nodes glide to the new layout, 300ms ease-out tween,
 *                      one union rebuild per frame
 *  pattern switch      instant: different text, nothing meaningful to morph
 *  drag, sliders, keys  no animation: direct manipulation stays 1:1
 *  inspector           enters 220ms ease-out (y 8 → 0), leaves 150ms
 *  copy button         label swaps with 2px blur crossfade, 200ms
 * ───────────────────────────────────────────────────────── */
const EASE_OUT = [0.19, 1, 0.22, 1]; // --ease-out-expo (Agentic motion token)
const IN = { duration: 0.3, ease: EASE_OUT }; // --duration-enter
const OUT = { duration: 0.15, ease: EASE_OUT };

const SAMPLES = {
  cascade: '/imagine\n/imagine\n/imagine\n/imagine\n/imagine',
  quote: "IDEAS DON'T\n+ RUN OUT\nTHEY MULTIPLY.\nTHE MORE\nYOU SHARE, -- THE MORE\nYOU GET.\n\nFLUID -- NODES",
  chain: 'Research\nDefine\nSketch\nPrototype\nTest\nShip\nLearn\nRepeat',
  tree: 'Product\n  Discover\n    Interviews\n    Analytics\n  Design\n    Flows\n    UI kit\n  Build\n    Web\n    iOS',
  radial: 'Brand\nVoice\nColour\nType\nMotion\nIcons\nLayout',
  grid: 'Plan\nMake\nTest\nShip\nLearn\nTune\nGrow\nShare\nRest',
  free: 'Start here\nThen this',
};
const HELP = {
  cascade: 'One node per line, stacked and staggered left and right.',
  quote: '"A -- B" puts two nodes on one row. "+ text" branches off the line above. A blank line starts a new group.',
  chain: 'Nodes side by side. Layout › Per row wraps it into a snake.',
  tree: 'Indent two spaces to make a child. Siblings share one trunk.',
  radial: 'The first line is the hub; the rest sit on straight spokes.',
  grid: 'A mesh linked right and down, with some links skipped so holes appear.',
  free: 'Build by hand: select a node and press Add node (or Tab), shift-click two nodes to link.',
};
/* only these layouts use the random seed; Shuffle is hidden elsewhere */
const RANDOM = new Set(['cascade', 'quote', 'grid']);
const PATTERNS = [['cascade', 'Cascade'], ['quote', 'Quote'], ['chain', 'Chain'], ['tree', 'Tree'], ['radial', 'Radial'], ['grid', 'Grid'], ['free', 'Free']];
const PALETTES = {
  Ink: { background: '#000000', shapeFill: '#FFFFFF', outline: '#FFFFFF', textColor: '#000000', style: 'fill' },
  'Paper line': { background: '#ECE9E5', shapeFill: '#ECE9E5', outline: '#111111', textColor: '#111111', style: 'outline' },
  Dusk: { background: '#ECE9E5', shapeFill: '#8AA6C4', outline: '#111111', textColor: '#111111', style: 'fill' },
  Cobalt: { background: '#FFFFFF', shapeFill: '#1F3CFF', outline: '#1F3CFF', textColor: '#FFFFFF', style: 'fill' },
  Tomato: { background: '#F4EFE6', shapeFill: '#E5462B', outline: '#111111', textColor: '#F4EFE6', style: 'fill' },
  Chalk: { background: '#161616', shapeFill: '#161616', outline: '#EDEAE6', textColor: '#EDEAE6', style: 'outline' },
};
const ROUTES = [['auto', 'Auto'], ['v', 'Vertical neck'], ['h', 'Horizontal neck'], ['vh', 'Down, then across'], ['hv', 'Across, then down'], ['line', 'Straight spoke'], ['curve', 'Curve']];
const SHAPE_COUNT = { cascade: 6, quote: 10, chain: 8, tree: 10, radial: 7, grid: 9, free: 3 };
const SHAPES_HELP = 'Shapes only: no text. Set how many shapes in Layout, their size under Size, then drag nodes and links, or use the corner handle to resize one.';
/* Google Fonts only: the same family names exist in Figma, so pasted text keeps its font. */
const FONTS = ['Inter', 'Inter Tight', 'DM Sans', 'Manrope', 'Space Grotesk', 'Archivo', 'Work Sans', 'Instrument Sans', 'IBM Plex Mono', 'JetBrains Mono', 'DM Serif Display', 'Playfair Display'];
const SINGLE_WEIGHT = new Set(['DM Serif Display']);
const fontLinks = {};
function loadFont(name, weight) {
  if (!fontLinks[name]) {
    fontLinks[name] = new Promise(res => {
      const l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}${SINGLE_WEIGHT.has(name) ? '' : ':wght@400;500;600;700'}&display=swap`;
      l.onload = l.onerror = res; document.head.appendChild(l);
    });
  }
  return fontLinks[name].then(() => document.fonts.load(`${weight} 40px "${name}"`)).catch(() => {});
}

/* Layout: each pattern gets only the controls it actually uses. key → engine field */
const LAYOUTS = {
  cascade: { verticalGap: [[30, 0, 200, 1], 'gap'], stagger: [[150, 0, 500, 1], 'stagger'] },
  quote: { verticalGap: [[30, 0, 200, 1], 'gap'], horizontalGap: [[56, 8, 300, 1], 'hgap'], drift: [[0.9, 0, 2, 0.05], 'drift'] },
  chain: { horizontalGap: [[48, 8, 300, 1], 'hgap'], rowGap: [[40, 0, 200, 1], 'gap'], perRow: [[4, 1, 12, 1], 'perRow'] },
  tree: { verticalGap: [[20, 0, 160, 1], 'gap'], indent: [[24, 0, 200, 1], 'indent'] },
  radial: { spreadX: [[150, 20, 600, 1], 'spreadX'], spreadY: [[150, 20, 600, 1], 'spreadY'], rotate: [[0, 0, 360, 1], 'rotate'] },
  grid: { columns: [[3, 1, 10, 1], 'cols'], columnGap: [[48, 8, 300, 1], 'hgap'], rowGap: [[40, 0, 200, 1], 'gap'], links: [[0.6, 0, 1, 0.05], 'links'] },
  free: { verticalGap: [[30, 0, 200, 1], 'gap'] },
};
/* shapes mode adds a "Shapes" count to every layout (there is no text to count lines from) */
const layoutsFor = (p, mode) => (mode === 'shapes' ? { shapes: [[SHAPE_COUNT[p], 1, 60, 1], 'count'], ...LAYOUTS[p] } : LAYOUTS[p]);
const layoutConfig = (p, mode) => ({ [p]: Object.fromEntries(Object.entries(layoutsFor(p, mode)).map(([k, [r]]) => [k, r])) });
const layoutParams = (p, vals, mode) => Object.fromEntries(Object.entries(layoutsFor(p, mode)).map(([k, [r, f]]) => [f, vals?.[k] ?? r[0]]));
const LAYOUT_CFG = Object.fromEntries(['text', 'shapes'].map(m => [m, Object.fromEntries(Object.keys(LAYOUTS).map(p => [p, layoutConfig(p, m)]))]));

/* Short, fixed-length tween: a spring's settle tail made shuffle feel slow. */
const MORPH = { duration: 0.3, ease: EASE_OUT };
const STYLE_DIALS = {
  shape: {
    neckWidth: [18, 2, 80, 1],
    fillet: [16, 0, 80, 1],
    cornerRadius: [14, 0, 60, 1],
    fullPills: false,
    paddingX: [22, 4, 90, 1],
    paddingY: [12, 2, 60, 1],
  },
  colour: {
    palette: { type: 'select', options: [...Object.keys(PALETTES), 'Custom'], default: 'Ink' },
    style: { type: 'select', options: [{ value: 'fill', label: 'Filled' }, { value: 'outline', label: 'Outline' }, { value: 'both', label: 'Fill + outline' }], default: 'fill' },
    background: { type: 'color', default: '#000000' },
    shapeFill: { type: 'color', default: '#FFFFFF' },
    outline: { type: 'color', default: '#FFFFFF' },
    textColor: { type: 'color', default: '#000000' },
    outlineWidth: [3, 0.5, 12, 0.5],
  },
  text: {
    font: { type: 'select', options: FONTS, default: 'Inter' },
    weight: { type: 'select', options: ['400', '500', '600', '700'], default: '400' },
    size: [44, 10, 160, 1],
    letterSpacing: [-0.5, -6, 12, 0.25],
    uppercase: false,
  },
  export: { _collapsed: true, background: true, text: true, shapePerGroup: true },
};
/* Shapes mode swaps the text folder for a size folder and drops text padding */
const { paddingX: _px, paddingY: _py, ...SHAPE_ONLY } = STYLE_DIALS.shape;
const STYLE_CFG = {
  text: STYLE_DIALS,
  shapes: {
    shape: SHAPE_ONLY,
    size: { width: [120, 8, 600, 1], height: [56, 8, 400, 1], widthVariation: [0.35, 0, 1, 0.01] },
    colour: { ...STYLE_DIALS.colour, textColor: { type: 'color', default: '#000000' } },
    export: { _collapsed: true, background: true, shapePerGroup: true },
  },
};
const TEXT_FALLBACK = { font: 'Inter', weight: '400', size: 44, letterSpacing: 0, uppercase: false };
const SHORTCUTS = {
  'shape.neckWidth': { key: 'w', interaction: 'drag' },
  'shape.fillet': { key: 'f', interaction: 'drag' },
  'shape.cornerRadius': { key: 'r', interaction: 'drag' },
  'text.size': { key: 's', interaction: 'drag' },
};
const STYLE_OPTS = { id: 'fluid-style', persist: { key: 'fluid-nodes-style-v2' }, shortcuts: SHORTCUTS };
const LAYOUT_OPTS = { id: 'fluid-layout' };

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const snap = G => JSON.stringify({ nodes: G.nodes, edges: G.edges });
const sameColours = (v, p) => p && ['background', 'shapeFill', 'outline', 'textColor', 'style'].every(k => String(v[k]).toLowerCase() === String(p[k]).toLowerCase());

export default function App({ nav }) {
  const reduced = useReducedMotion();
  const [doc, setDoc] = useState(() => ({ pattern: 'quote', seed: 7, ...store.get('fluid-nodes-doc', {}), texts: { ...SAMPLES, ...store.get('fluid-nodes-doc', {}).texts } }));
  const mode = doc.mode === 'shapes' ? 'shapes' : 'text';
  const lay = useDialKitController('Layout', LAYOUT_CFG[mode][doc.pattern], LAYOUT_OPTS);
  const dk = useDialKitController('Style', STYLE_CFG[mode], STYLE_OPTS);
  const v = dk.values, tv = v.text || TEXT_FALLBACK, sz = v.size || { width: 120, height: 56, widthVariation: 0.35 };
  const S = {
    mode, seed: doc.seed,
    style: v.colour.style, bg: v.colour.background, fill: v.colour.shapeFill, line: v.colour.outline, text: v.colour.textColor, stroke: v.colour.outlineWidth,
    pill: v.shape.fullPills, radius: v.shape.cornerRadius, neck: v.shape.neckWidth, fillet: v.shape.fillet, padX: v.shape.paddingX ?? 22, padY: v.shape.paddingY ?? 12,
    shapeW: sz.width, shapeH: sz.height, shapeVary: sz.widthVariation,
    font: tv.font, weight: tv.weight, size: tv.size, track: tv.letterSpacing, upper: tv.uppercase,
    showBg: v.export.background, withText: mode === 'text' && v.export.text !== false, split: v.export.shapePerGroup, snap: true,
    L: layoutParams(doc.pattern, lay.values[doc.pattern], mode),
  };
  E.setSettings(S);
  const styleKey = [mode, S.pill, S.radius, S.neck, S.fillet, S.padX, S.padY, S.shapeW, S.shapeH, S.shapeVary, S.font, S.weight, S.size, S.track, S.upper].join('|');
  const layoutKey = mode + '|' + doc.pattern + '|' + JSON.stringify(S.L);

  const G = useRef(store.get('fluid-nodes-graph', null) || { nodes: [], edges: [], dirty: false });
  const [, bump] = useReducer(x => x + 1, 0);
  const [sel, setSel] = useState(null);
  const [view, setView] = useState(null);
  const [fontsReady, setFontsReady] = useState(0);
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState(null);
  const [edit, setEdit] = useState(null);
  const hist = useRef([]), redo = useRef([]), anim = useRef(null), svg = useRef(null), stage = useRef(null), drag = useRef(null);

  /* picking a palette writes its colours; editing a colour by hand shows "Custom" */
  const lastPal = useRef(v.colour.palette);
  useEffect(() => {
    const pal = v.colour.palette;
    if (pal !== lastPal.current) { lastPal.current = pal; if (PALETTES[pal]) dk.setValues({ colour: PALETTES[pal] }); return; }
    if (pal !== 'Custom' && !sameColours(v.colour, PALETTES[pal])) { lastPal.current = 'Custom'; dk.setValues({ colour: { palette: 'Custom' } }); }
  }, [v.colour.palette, v.colour.background, v.colour.shapeFill, v.colour.outline, v.colour.textColor, v.colour.style]);

  /* ---------- graph changes ---------- */
  const fitTo = g => {
    const b = E.bounds(E.build(g)), m = Math.max(60, S.size);
    setView([b.x - m, b.y - m, b.width + 2 * m, b.height + 2 * m + 70]); // extra room for the inspector
  };
  const stopMorph = () => { if (anim.current) { anim.current.finish(); anim.current = null; } };
  function apply(next, { morph = false, fit = true } = {}) {
    stopMorph();
    const prev = G.current.nodes;
    if (fit) fitTo(next);
    G.current = next;
    if (!morph || reduced || !prev.length) { bump(); return; }
    const to = next.nodes.map(n => ({ x: n.x, y: n.y }));
    const from = next.nodes.map((n, i) => prev[i] || prev[prev.length - 1]).map(p => ({ x: p.x, y: p.y }));
    const set = t => next.nodes.forEach((n, i) => { n.x = from[i].x + (to[i].x - from[i].x) * t; n.y = from[i].y + (to[i].y - from[i].y) * t; });
    set(0); bump();
    const a = animate(0, 1, { ...MORPH, onUpdate: t => { set(t); soon(); } });
    anim.current = { finish: () => { a.stop(); set(1); bump(); } };
    a.then(() => { if (anim.current) { anim.current = null; set(1); bump(); } });
  }
  const commit = before => { hist.current.push(before); if (hist.current.length > 120) hist.current.shift(); redo.current = []; G.current.dirty = true; };
  /* regenerate; `undoable` keeps the old layout one ⌘Z away (pattern switch, shuffle, button) */
  const regen = (opts = {}, d = doc) => {
    if (opts.undoable && G.current.nodes.length) { hist.current.push(snap(G.current)); redo.current = []; }
    setSel(null);
    const m = d.mode === 'shapes' ? 'shapes' : 'text', L = layoutParams(d.pattern, d.pattern === doc.pattern && m === mode ? lay.values[d.pattern] : null, m);
    E.setSettings({ ...S, mode: m, seed: d.seed, L });
    apply(E.generate(d.pattern, m === 'shapes' ? E.shapesText(d.pattern, L.count, d.seed) : d.texts[d.pattern], d.seed), opts);
    E.setSettings(S);
  };
  const undo = (back = true) => {
    const from = back ? hist.current : redo.current, to = back ? redo.current : hist.current;
    if (!from.length) return;
    stopMorph(); to.push(snap(G.current));
    const s = JSON.parse(from.pop()); G.current = { ...s, dirty: true }; setSel(null); fitTo(G.current); bump();
  };

  /* fonts: load the Google font, then re-measure */
  useEffect(() => {
    let live = true;
    loadFont(S.font, S.weight).then(() => live && setFontsReady(f => f + 1));
    return () => { live = false; };
  }, [S.font, S.weight]);
  const booted = useRef(false), lastLayout = useRef(layoutKey), holdRegen = useRef(false);
  useEffect(() => {
    if (!fontsReady) return;
    if (!booted.current) { booted.current = true; E.syncUid(G.current.nodes); if (G.current.nodes.length) { fitTo(G.current); bump(); } else regen({ fit: true }); return; }
    if (holdRegen.current) { bump(); return; } // a preset is loading its own canvas
    if (!G.current.dirty) regen({ fit: true }); else bump();
  }, [styleKey, fontsReady]);
  /* layout controls always re-lay out (that is their whole job), even after hand edits */
  useEffect(() => {
    const [prevMode, prevPattern] = lastLayout.current.split('|');
    lastLayout.current = layoutKey;
    if (!booted.current || holdRegen.current || prevPattern !== doc.pattern || prevMode !== mode) return; // pattern/mode switch already regenerated
    regen({ fit: true });
  }, [layoutKey]);

  useEffect(() => { store.set('fluid-nodes-doc', doc); });
  useEffect(() => { const t = setTimeout(() => store.set('fluid-nodes-graph', G.current), 300); return () => clearTimeout(t); });

  /* ---------- presets: the whole design (pattern, text, dials and the node graph itself) ---------- */
  const capture = () => ({
    doc: { pattern: doc.pattern, mode, seed: doc.seed, texts: doc.texts },
    layout: lay.values, style: dk.values,
    graph: { nodes: G.current.nodes, edges: G.current.edges },
  });
  const pendingLoad = useRef(null);
  const loadPreset = data => {
    stopMorph(); hist.current.push(snap(G.current)); redo.current = [];
    holdRegen.current = true; pendingLoad.current = data; setSel(null); setEdit(null);
    setDoc(d => ({ ...d, ...data.doc, texts: { ...d.texts, ...data.doc.texts }, _load: (d._load || 0) + 1 }));
  };
  useEffect(() => {
    const data = pendingLoad.current; if (!data) return; pendingLoad.current = null;
    /* wait one tick so the dial panels have switched to the preset's mode and pattern */
    setTimeout(() => {
      dk.setValues(data.style); lay.setValues(data.layout);
      setTimeout(() => {
        G.current = { ...JSON.parse(JSON.stringify(data.graph)), dirty: true };
        E.syncUid(G.current.nodes); fitTo(G.current); bump();
        holdRegen.current = false;
      }, 60);
    }, 0);
  }, [doc._load]);
  const migrate = () => (store.get('fluid-nodes-style-v2', {})?.presets || []).map(p => ({ name: p.name, data: { ...capture(), style: { ...dk.values, ...unflatten(p.values) } } }));

  const pickPattern = p => { if (p === doc.pattern) return; const d = { ...doc, pattern: p }; setDoc(d); regen({ undoable: true }, d); };
  const pickMode = m => { if (m === mode) return; const d = { ...doc, mode: m }; setDoc(d); regen({ undoable: true }, d); };
  const shuffle = () => { const d = { ...doc, seed: (Math.random() * 1e9) | 0 }; setDoc(d); regen({ morph: true, undoable: true }, d); };
  const typeT = useRef();
  const onText = val => {
    const d = { ...doc, texts: { ...doc.texts, [doc.pattern]: val } }; setDoc(d);
    clearTimeout(typeT.current); typeT.current = setTimeout(() => regen({ fit: true }, d), 220);
  };

  /* ---------- export ---------- */
  const copySVG = async () => {
    const s = E.exportSVG(G.current);
    try { await navigator.clipboard.writeText(s); setCopied(true); clearTimeout(copySVG.t); copySVG.t = setTimeout(() => setCopied(false), 1600); }
    catch { setCode(s); }
  };

  /* ---------- editing ---------- */
  const node = id => G.current.nodes.find(n => n.id === id);
  function addLinked(from, at) {
    commit(snap(G.current));
    const gap = S.L.gap ?? 30, ns = G.current.nodes;
    const low = ns.length ? ns.reduce((m, x) => (x.y > m.y ? x : m)) : { x: 0, y: -E.hOf() - gap };
    const base = from || low, n = E.mk(mode === 'shapes' ? 'a' + Date.now().toString(36) : 'New', at ? at.x : base.x + (from ? 30 : 0), at ? at.y : base.y + (from ? E.box(from).h / 2 + E.hOf() / 2 : E.hOf()) + gap);
    if (from && mode === 'shapes') { if (from.w != null) n.w = from.w; if (from.h != null) n.h = from.h; if (from.r != null) n.r = from.r; }
    G.current.nodes.push(n); if (from) G.current.edges.push({ a: from.id, b: n.id, route: 'auto' });
    setSel({ t: 'n', id: n.id }); bump(); if (mode === 'text') setTimeout(() => startEdit(n.id), 30);
  }
  function delSel() {
    if (!sel) return; commit(snap(G.current));
    const g = G.current;
    if (sel.t === 'n') { g.nodes = g.nodes.filter(n => n.id !== sel.id); g.edges = g.edges.filter(e => e.a !== sel.id && e.b !== sel.id); }
    else g.edges.splice(sel.i, 1);
    setSel(null); bump();
  }
  function toggleLink(a, b) {
    commit(snap(G.current));
    const es = G.current.edges, i = es.findIndex(e => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    if (i >= 0) es.splice(i, 1); else es.push({ a, b, route: 'auto' });
    bump();
  }
  function startEdit(id) {
    if (mode === 'shapes') return;
    const r = svg.current?.querySelector(`.hit[data-n="${CSS.escape(id)}"]`), n = node(id); if (!r || !n) return;
    const a = r.getBoundingClientRect(), s = stage.current.getBoundingClientRect();
    setEdit({ id, value: n.text, left: a.left - s.left, top: a.top - s.top, w: Math.max(120, a.width), h: Math.max(36, a.height), before: snap(G.current) });
  }
  const endEdit = ok => {
    if (!edit) return; const n = node(edit.id);
    if (ok && n && edit.value !== n.text) { commit(edit.before); n.text = edit.value; }
    setEdit(null); bump();
  };

  /* ---------- canvas pointer ---------- */
  const pt = ev => { const p = svg.current.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.current.getScreenCTM().inverse()); };
  const raf = useRef(0);
  const soon = () => { if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; bump(); }); };
  const onDown = ev => {
    setTouched(true);
    if (drag.current) return; // ignore a second finger mid-drag
    const h = ev.target.closest('.hit'), eh = ev.target.closest('.ehit'), rz = ev.target.closest('.rsz');
    if (rz && sel?.t === 'n') {
      const n = node(sel.id), b = E.box(n);
      drag.current = { kind: 'resize', n, before: snap(G.current), moved: false, pid: ev.pointerId, w0: b.w, h0: b.h };
      svg.current.setPointerCapture(ev.pointerId); return;
    }
    if (h) {
      const id = h.dataset.n;
      if (ev.shiftKey && sel?.t === 'n' && sel.id !== id) { toggleLink(sel.id, id); return; }
      stopMorph();
      const n = node(id), p = pt(ev);
      drag.current = { n, sx: p.x, sy: p.y, nx: n.x, ny: n.y, before: snap(G.current), moved: false, pid: ev.pointerId };
      svg.current.setPointerCapture(ev.pointerId);
      if (sel?.id !== id) setSel({ t: 'n', id });
    } else if (eh) {
      const i = +eh.dataset.e, geo = E.build(G.current).edgeGeo.find(x => x.i === i), e = G.current.edges[i], p = pt(ev);
      setSel({ t: 'e', i });
      if (geo?.axis) { drag.current = { kind: 'edge', e, geo, sx: p.x, sy: p.y, before: snap(G.current), moved: false, pid: ev.pointerId }; svg.current.setPointerCapture(ev.pointerId); }
    } else setSel(null);
  };
  const onMove = ev => {
    const d = drag.current; if (!d || ev.pointerId !== d.pid) return;
    const p = pt(ev);
    if (d.kind === 'resize') {
      /* symmetric about the node's centre, so links and neighbours stay where they are */
      const w = Math.max(8, Math.round(2 * Math.abs(p.x - d.n.x))), hh = Math.max(8, Math.round(2 * Math.abs(p.y - d.n.y)));
      if (w !== d.w0 || hh !== d.h0) d.moved = true; d.n.w = w; d.n.h = hh; soon(); return;
    }
    if (d.kind === 'edge') {
      /* drag a link: bars slide along their lane, curves bow sideways */
      const { geo, e } = d, dx = p.x - d.sx, dy = p.y - d.sy;
      const delta = geo.axis === 'x' ? dx : geo.axis === 'y' ? dy : dx * geo.dir[0] + dy * geo.dir[1];
      if (Math.abs(delta) < 1 && !d.moved) return;
      d.moved = true; e.route = geo.r;
      if (geo.axis === 'bend') e.bend = Math.round(geo.at + delta); else e.ax = Math.round(geo.at + delta);
      soon(); return;
    }
    let x = d.nx + p.x - d.sx, y = d.ny + p.y - d.sy;
    if (S.snap) { x = Math.round(x / 4) * 4; y = Math.round(y / 4) * 4; }
    if (Math.abs(x - d.nx) + Math.abs(y - d.ny) > 1) d.moved = true;
    d.n.x = x; d.n.y = y; soon();
  };
  const onUp = ev => { const d = drag.current; if (!d || ev.pointerId !== d.pid) return; if (d.moved) commit(d.before); drag.current = null; };
  const onDbl = ev => {
    const h = ev.target.closest('.hit');
    if (h) return startEdit(h.dataset.n);
  };

  /* keyboard: never animated */
  useEffect(() => {
    const onKey = e => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(!e.shiftKey); return; }
      if (mod && e.key.toLowerCase() === 'c' && !typing && !window.getSelection().toString()) { e.preventDefault(); copySVG(); return; }
      if (e.key === 'Escape') { setSel(null); setCode(null); return; }
      if (typing || !sel) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSel(); }
      else if (sel.t === 'n' && e.key === 'Enter') { e.preventDefault(); startEdit(sel.id); }
      else if (sel.t === 'n' && e.key === 'Tab') { e.preventDefault(); addLinked(node(sel.id)); }
      else if (sel.t === 'n' && e.key.startsWith('Arrow')) {
        e.preventDefault(); const n = node(sel.id), d = e.shiftKey ? 10 : 1; commit(snap(G.current));
        if (e.key === 'ArrowLeft') n.x -= d; if (e.key === 'ArrowRight') n.x += d; if (e.key === 'ArrowUp') n.y -= d; if (e.key === 'ArrowDown') n.y += d; bump();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /* ---------- render ---------- */
  const g = E.build(G.current);
  const vb = view || [0, 0, 800, 600], sw = Math.max(1.5, vb[2] / 500);
  const selBox = sel?.t === 'n' ? g.boxes.get(sel.id) : null;
  const selEdge = sel?.t === 'e' ? g.edgeGeo.find(x => x.i === sel.i) : null;
  const selNode = sel?.t === 'n' ? node(sel.id) : null;
  const selLink = sel?.t === 'e' ? G.current.edges[sel.i] : null;
  const live = `'${S.font}', Inter, Helvetica, Arial, sans-serif`;

  return (
    <Studio nav={nav ?? <Mark />}
      actions={<>
        <Button variant="outline" className="max-[820px]:hidden" onClick={() => undo(true)}>Undo</Button>
        <Button variant="outline" className="max-[820px]:hidden" onClick={() => fitTo(G.current)}>Fit</Button>
        <Button variant="outline" className="max-[820px]:hidden" onClick={() => setCode(E.exportSVG(G.current))}>View SVG</Button>
        <CopyButton onClick={copySVG} label={copied ? 'Copied, paste in Figma' : 'Copy SVG for Figma'} />
      </>}
      side={<>
        <Section>
          <Choice label="Node content" value={mode} onChange={pickMode} options={[['text', 'Text nodes'], ['shapes', 'Shapes only']]} />
          <Choice label="Pattern" value={doc.pattern} onChange={pickPattern} options={PATTERNS} columns={4} />
          {mode === 'text' && <Textarea className="field-sizing-fixed h-33 shrink-0 resize-y" value={doc.texts[doc.pattern]} onChange={e => onText(e.target.value)} spellCheck={false} aria-label="Node text, one per line" />}
          <FieldDescription>{mode === 'shapes' ? SHAPES_HELP : HELP[doc.pattern]}</FieldDescription>
          <div className="flex flex-wrap gap-2">
            {(RANDOM.has(doc.pattern) || mode === 'shapes') && <Button variant="outline" size="sm" onClick={shuffle}>Shuffle layout</Button>}
            <Button variant="outline" size="sm" onClick={() => regen({ morph: true, undoable: true })}>Reset layout</Button>
            <Button variant="outline" size="sm" onClick={() => addLinked(sel?.t === 'n' ? node(sel.id) : null)}>Add node</Button>
          </div>
        </Section>
        <Section title="Colours">
          <ColourSets value={[S.bg, S.fill]} onChange={(pair, set) => dk.setValues({ colour: nodeColours(set, pair, v.colour.style) })} />
        </Section>
        <Presets storeKey="studio-presets-fluid" tool="fluid-nodes" capture={capture} load={loadPreset} thumb={() => thumbnail(svg.current, S.bg)} migrate={migrate} />
        <Dials />
      </>}>

        <div className={STAGE} ref={stage} style={{ backgroundColor: S.bg }}>
          <svg ref={svg} viewBox={vb.join(' ')} preserveAspectRatio="xMidYMid meet" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl}>
            {g.comps.map((c, i) => <path key={i} d={c.d} fillRule="evenodd" {...E.paint(c)} />)}
            {S.withText && G.current.nodes.map(n => {
              const p = E.textPos(g.boxes.get(n.id), g.capH);
              return <text key={n.id} x={p.x} y={p.y} fontFamily={live} fontSize={S.size} fontWeight={S.weight} letterSpacing={S.track} fill={E.inkOf(n)} style={{ whiteSpace: 'pre' }}>{E.label(n.text)}</text>;
            })}
            {g.edgeGeo.map(e => <path key={'e' + e.i} className={'ehit' + (e.axis ? ' drag' : '')} data-e={e.i} d={e.d} />)}
            {G.current.nodes.map(n => { const b = g.boxes.get(n.id); return <rect key={'h' + n.id} className="hit" data-n={n.id} x={b.x0} y={b.y0} width={b.w} height={b.h} rx={b.r} />; })}
            {selBox && <rect className="selring" x={selBox.x0 - 6} y={selBox.y0 - 6} width={selBox.w + 12} height={selBox.h + 12} rx={selBox.r + 6} strokeWidth={sw} strokeDasharray={`${sw * 3} ${sw * 2}`} />}
            {selEdge && <path className="seledge" d={selEdge.d} strokeWidth={sw} />}
            {selBox && <rect className="rsz" x={selBox.x1 + 6 - sw * 4} y={selBox.y1 + 6 - sw * 4} width={sw * 8} height={sw * 8} rx={sw * 2} strokeWidth={sw}><title>Drag to resize</title></rect>}
          </svg>

          {edit && (
            <input className="node-edit" autoFocus value={edit.value} onFocus={e => e.target.select()}
              style={{ left: edit.left, top: edit.top, width: edit.w, height: edit.h, font: `${S.weight} ${Math.max(14, Math.min(40, edit.h * 0.45))}px ${live}` }}
              onChange={e => setEdit({ ...edit, value: e.target.value })} onBlur={() => endEdit(true)}
              onKeyDown={e => { if (e.key === 'Enter') endEdit(true); if (e.key === 'Escape') endEdit(false); e.stopPropagation(); }} aria-label="Edit node text" />
          )}

          <div className={cn('pointer-events-none absolute inset-x-3 top-3 flex flex-wrap gap-1.5 transition-opacity max-[820px]:hidden', touched && 'opacity-0')}>
            <Badge variant="secondary">Drag nodes and links</Badge>{mode === 'text' && <Badge variant="secondary">Double-click to edit</Badge>}<Badge variant="secondary">Corner handle resizes</Badge><Badge variant="secondary">Shift-click to link</Badge><Badge variant="secondary">Tab adds a linked node</Badge><Badge variant="secondary">Hold W, F or R and drag to tune</Badge>
          </div>

          <AnimatePresence>
            {(selNode || selLink) && (
              <motion.div className="absolute inset-x-3 bottom-4 z-10 mx-auto flex w-fit flex-wrap items-center justify-center gap-1.5 rounded-xl bg-popover p-1.5 text-popover-foreground shadow-md ring-1 ring-foreground/10" key={sel.t} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0, transition: IN }} exit={{ opacity: 0, y: 6, transition: OUT }}>
                {selNode ? (
                  <>
                    {mode === 'text' && <Input className="w-36" value={selNode.text} aria-label="Node text"
                      onFocus={e => (e.target.dataset.before = snap(G.current))}
                      onChange={e => { selNode.text = e.target.value; G.current.dirty = true; bump(); }}
                      onBlur={e => { if (e.target.dataset.before !== snap(G.current)) commit(e.target.dataset.before); }} />}
                    <Num label="W" title="Width" value={selNode.w} auto={selBox?.w} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selNode.w; else selNode.w = Math.max(4, x); G.current.dirty = true; bump(); }} />
                    <Num label="H" title="Height" value={selNode.h} auto={selBox?.h} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selNode.h; else selNode.h = Math.max(4, x); G.current.dirty = true; bump(); }} />
                    <Num label="R" title="Corner radius" value={selNode.r} auto={selBox?.r} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selNode.r; else selNode.r = Math.max(0, x); G.current.dirty = true; bump(); }} />
                    <Swatch title="Group fill" label="Fill" value={selNode.fill || S.fill} onPick={x => { selNode.fill = x; G.current.dirty = true; bump(); }} />
                    {mode === 'text' && <Swatch title="Text colour" label="Text" value={selNode.ink || S.text} onPick={x => { selNode.ink = x; G.current.dirty = true; bump(); }} />}
                    <Button variant="outline" onClick={() => { commit(snap(G.current)); ['fill', 'ink', 'w', 'h', 'r'].forEach(k => delete selNode[k]); bump(); }} title="Back to the global size and colours">Reset</Button>
                    <Button variant="outline" onClick={() => addLinked(selNode)}>Add</Button>
                    <Button variant="destructive" onClick={delSel}>Delete</Button>
                  </>
                ) : (
                  <>
                    <NativeSelect value={selLink.route || 'auto'} aria-label="Route" onChange={e => { commit(snap(G.current)); selLink.route = e.target.value; delete selLink.ax; delete selLink.bend; bump(); }}>
                      {ROUTES.map(([k, t]) => <NativeSelectOption key={k} value={k}>{t}</NativeSelectOption>)}
                    </NativeSelect>
                    <Num label="Width" title="Link width (blank = Neck Width)" value={selLink.w} auto={S.neck} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selLink.w; else selLink.w = Math.max(1, x); G.current.dirty = true; bump(); }} />
                    {selEdge?.axis === 'bend'
                      ? <Num label="Bend" title="How far the curve bows sideways (or drag the link)" value={selLink.bend} auto={0} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selLink.bend; else selLink.bend = x; bump(); }} />
                      : selEdge?.axis && <Num label="Lane" title="Where the bar runs (or drag the link)" value={selLink.ax} auto={Math.round(selEdge.at)} onStart={() => snap(G.current)} onEnd={commit} onChange={x => { if (x == null) delete selLink.ax; else { selLink.ax = x; selLink.route = selEdge.r; } bump(); }} />}
                    <Button variant="outline" onClick={() => { commit(snap(G.current)); selLink.route = 'auto'; ['ax', 'w', 'bend'].forEach(k => delete selLink[k]); bump(); }}>Reset</Button>
                    <Button variant="destructive" onClick={delSel}>Delete link</Button>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      <CodeDialog code={code} copied={copied} onCopy={copySVG} onClose={() => setCode(null)} />
    </Studio>
  );
}

/* Number field with a label; blank means "auto" (shows the computed value as placeholder).
 * One undo step per focus, not per keystroke. */
function Num({ label, title, value, auto, onChange, onStart, onEnd }) {
  const before = useRef(null), [draft, setDraft] = useState(null); // what is being typed, before any limit applies
  return (
    <InputGroup className="w-auto" title={title}>
      <InputGroupAddon>{label}</InputGroupAddon>
      <InputGroupInput type="number" className="w-16 flex-none" value={draft ?? value ?? ''} placeholder={auto != null ? String(Math.round(auto)) : 'auto'} aria-label={title}
        onFocus={() => { before.current = onStart(); }}
        onChange={e => { setDraft(e.target.value); onChange(e.target.value === '' ? null : +e.target.value); }}
        onBlur={() => { setDraft(null); if (before.current && before.current !== onStart()) onEnd(before.current); before.current = null; }} />
    </InputGroup>
  );
}

function Swatch({ label, title, value, onPick }) {
  const now = useRef({}); now.current = { value, onPick }; // the open picker outlives this render
  const pick = e => toggleColorPicker(e.currentTarget, { label: title, get: () => now.current.value, set: x => now.current.onPick(x) });
  return <Button variant="ghost" title={title} aria-label={title} className="gap-2 px-1 text-muted-foreground" onClick={pick}><span className="size-5 rounded-sm ring-1 ring-foreground/15" style={{ background: `linear-gradient(${value}, ${value}), repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 0 / 8px 8px` }} /><span className="max-[1100px]:hidden">{label}</span></Button>;
}

/* The panel subscribes to DialKit itself; memo keeps canvas frames from re-rendering it. */
const Dials = memo(function Dials() {
  return <div className="dials min-h-0 flex-1 overflow-auto max-[820px]:h-[70vh]"><DialRoot mode="inline" productionEnabled theme="light" /></div>;
});

function Mark() {
  return (
    <svg viewBox="0 0 44 26" aria-hidden="true" className="w-9">
      <rect x="1" y="1" width="22" height="11" rx="5.5" fill="currentColor" />
      <rect x="18" y="14" width="25" height="11" rx="5.5" fill="currentColor" />
      <rect x="18" y="8" width="5" height="10" fill="currentColor" />
    </svg>
  );
}
