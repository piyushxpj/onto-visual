import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { DialRoot, useDialKitController } from 'dialkit';
import 'dialkit/styles.css';
import { motion, AnimatePresence } from 'motion/react';
import * as D from './engine';
import { PATTERN_CFG, PCFG, PALETTES, STYLE_CFG, SPIRAL_TILES, normalise } from './settings';
import { Presets, thumbnail } from '../presets';

/* ─────────────────────────────────────────────────────────
 * MOTION STORYBOARD
 *  everything on the canvas      instant: sliders, painting and shuffles are 1:1
 *  copy button                   label swaps with 2px blur crossfade, 200ms
 *  code sheet                    scale .96 → 1 + fade, 200ms in / 150ms out
 * ───────────────────────────────────────────────────────── */
const EASE_OUT = [0.19, 1, 0.22, 1]; // --ease-out-expo (Agentic motion token)
const IN = { duration: 0.3, ease: EASE_OUT }, OUT = { duration: 0.15, ease: EASE_OUT };

const PATTERNS = [['blobs', 'Blobs'], ['rings', 'Rings'], ['bars', 'Bars'], ['text', 'Text'], ['shape', 'Shape'], ['scatter', 'Scatter'], ['image', 'Image'], ['paint', 'Paint']];
const HELP = {
  blobs: 'Organic clusters from smooth noise. Amount sets how much of the grid fills.',
  rings: 'Concentric rings or a spiral. Spacing and Thickness are in cells; Wobble bends the bands, Gaps breaks them into arcs.',
  bars: 'Columns of dots hanging, standing or dripping from both edges.',
  text: 'Your words, drawn in dots. Use | for a line break, e.g. DOT|FIELD. To make fluid words easier to read, lower Spacing and raise Links and Columns.',
  shape: 'A single shape: circle, ring, diamond, heart, star, cross or wave.',
  scatter: 'Random dots, then smoothed into cave-like clusters.',
  image: 'Dark areas of the image become dots. Upload your own, or use the sample.',
  paint: 'Start empty or full and paint by hand.',
};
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

const SHORTCUTS = { 'dots.size': { key: 'd', interaction: 'drag' }, 'dots.hole': { key: 'h', interaction: 'drag' }, 'dots.spacing': { key: 's', interaction: 'drag' } };
const STYLE_KEY = 'dot-field-style-v4';
const STYLE_OPTS = { id: 'dots-style', persist: { key: STYLE_KEY }, shortcuts: SHORTCUTS };
const PATTERN_OPTS = { id: 'dots-pattern' };

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or unavailable */ } },
};
const sameColours = (v, p) => p && ['background', 'dots', 'style'].every(k => String(v[k]).toLowerCase() === String(p[k]).toLowerCase());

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
  /* the Dots folder follows the join mode; each mode remembers its own settings */
  const [join, setJoin] = useState(() => { const j = store.get(STYLE_KEY, {})?.values?.['dots.join']; return STYLE_CFG[j] ? j : 'fluid'; });
  const sty = useDialKitController('Style', STYLE_CFG[join], STYLE_OPTS);
  const v = sty.values, modeMemo = useRef({}), firstJoin = useRef(true);
  useEffect(() => { if (v.dots.join !== join) { modeMemo.current[join] = v.dots; setJoin(v.dots.join); } }, [v.dots.join]);
  useEffect(() => {
    if (firstJoin.current) { firstJoin.current = false; return; }
    const { join: _, ...own } = modeMemo.current[join] || normalise({ style: { dots: { join } } }).style.dots;
    sty.setValues({ dots: own });
  }, [join]);

  /* the design in full: visible dials plus the finer values a look or an older preset brought along */
  const full = normalise({ doc, pattern: { [doc.pattern]: { ...doc.fine?.[doc.pattern], ...pat.values[doc.pattern] }, variation: pat.values.variation }, style: { ...v, hidden: doc.hidden } });
  const po = { ...full.pattern[doc.pattern], ...full.pattern.variation };
  const dt = full.style.dots, hd = full.style.hidden;
  const st = {
    fluid: dt.join === 'fluid', tightLinks: !['blobs', 'scatter', 'paint'].includes(doc.pattern), spacing: dt.spacing, links: dt.links, neck: dt.neck,
    cols: v.field.columns, rows: v.field.rows, pitch: hd.pitch, layout: dt.layout || 'square',
    dot: dt.shape || 'circle', dotSize: dt.size, hole: dt.hole > 0 ? hd.holeShape || dt.shape || 'circle' : 'none', holeSize: dt.hole, corner: dt.corner ?? 0.35,
    holeCorner: hd.holeCorner, rotate: hd.rotate, rotateJitter: hd.rotateJitter, jitter: hd.jitter, seed: doc.seed,
    bridges: dt.join === 'grid', bridgeWidth: dt.bridge, fillGaps: hd.fillGaps,
    sizeMode: dt.sizes, minSize: dt.smallest, vary: hd.vary, angle: hd.angle, sizeNoise: hd.noiseScale, edgeDepth: hd.edgeDepth,
  };
  const C = v.colour;

  /* palette select writes colours; hand edits flip it to Custom */
  const lastPal = useRef(C.palette);
  useEffect(() => {
    if (C.palette !== lastPal.current) { lastPal.current = C.palette; if (PALETTES[C.palette]) sty.setValues({ colour: PALETTES[C.palette] }); return; }
    if (C.palette !== 'Custom' && !sameColours(C, PALETTES[C.palette])) { lastPal.current = 'Custom'; sty.setValues({ colour: { palette: 'Custom' } }); }
  }, [C.palette, C.background, C.dots, C.style]);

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
  const geo = useMemo(() => D.geometry(grid, mask, sizes, { ...st, forced: liveEdits }), [grid, mask, sizes, st.fluid, st.tightLinks, st.spacing, st.links, st.neck, st.dot, st.dotSize, st.hole, st.holeSize, st.corner, st.holeCorner, st.rotate, st.rotateJitter, st.jitter, st.seed, st.bridges, st.bridgeWidth, st.fillGaps, st.vary]);
  const B = v.backdrop, bdW = Math.ceil(grid.width + 2 * st.pitch), bdH = Math.ceil(grid.height + 2 * st.pitch);
  const backD = useMemo(() => (B.show ? D.backdrop(bdW, bdH, { ...B, scale: hd.bScale, gradient: hd.bGradient, angle: hd.bAngle, roughness: hd.bRoughness }, doc.seed) : ''), [B.show, B.coverage, B.grain, hd.bScale, hd.bGradient, hd.bAngle, hd.bRoughness, bdW, bdH, doc.seed]);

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
  /* fluid dots don't sit on cells: clicking one erases it, and erasing works as a round brush */
  const dotAt = p => (geo.pts || []).find(q => Math.hypot(q.x - p.x, q.y - p.y) <= q.r + 1);
  const brush = (p, val, i) => {
    if (!st.fluid || val) return i >= 0 ? [i] : [];
    const q = dotAt(p) || p, rad = st.spacing * st.pitch * 0.5, ids = grid.cells.flatMap((c, k) => (Math.hypot(c.x - q.x, c.y - q.y) < rad ? [k] : []));
    if (q.i != null) ids.push(q.i);
    return ids;
  };
  const onDown = ev => {
    const p = pt(ev), i = grid.nearest(p.x, p.y); if (i < 0 || paint.current) return;
    hist.current.push(JSON.stringify(edits)); redo.current = [];
    const val = ev.altKey || ev.shiftKey ? 0 : (st.fluid ? dotAt(p) : mask[i]) ? 0 : 1;
    paint.current = { val, last: i, at: p, pid: ev.pointerId }; svg.current.setPointerCapture(ev.pointerId); setCells(brush(p, val, i), val);
  };
  const onMove = ev => {
    const p = pt(ev), i = grid.nearest(p.x, p.y);
    if (!paint.current) { setHover(i); return; }
    if (ev.pointerId !== paint.current.pid) return;
    /* walk the segment since the last event so fast strokes leave no gaps */
    const a = paint.current.at, steps = Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / (st.pitch * 0.4)), ids = new Set();
    for (let k = 1; k <= steps; k++) { const q = { x: a.x + (p.x - a.x) * k / steps, y: a.y + (p.y - a.y) * k / steps }; for (const j of brush(q, paint.current.val, grid.nearest(q.x, q.y))) ids.add(j); }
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
    modeMemo.current = {}; sty.resetValues(); pat.resetValues(); patReset.current = true;
  };
  useEffect(() => { if (patReset.current) { patReset.current = false; pat.resetValues(); } }, [doc._reset]);
  /* ---------- presets: pattern, every dial and the painted dots ---------- */
  const capture = () => ({ ...full, edits });
  const pendingLoad = useRef(null);
  const loadPreset = raw => {
    const data = normalise(raw), pn = data.doc.pattern;
    pendingLoad.current = data;
    setJoin(data.style.dots.join);
    setDoc(d => ({ ...d, ...data.doc, hidden: data.style.hidden, fine: { [pn]: data.pattern[pn] }, _load: (d._load || 0) + 1 }));
  };
  const loadSpiralTiles = () => loadPreset({ ...SPIRAL_TILES, doc: { ...doc, pattern: 'rings', invert: false }, edits });
  useEffect(() => {
    const data = pendingLoad.current; if (!data) return; pendingLoad.current = null;
    setTimeout(() => { // after the dial panels switch to the preset's pattern and join mode
      sty.setValues(data.style); pat.setValues(data.pattern);
      hist.current.push(JSON.stringify(edits)); redo.current = [];
      setEdits(data.edits);
    }, 0);
  }, [doc._load]);
  const clearEdits = () => { hist.current.push(JSON.stringify(edits)); setEdits({ key: gridKey, cells: {} }); };
  const editCount = Object.keys(liveEdits).length;

  /* ---------- export ---------- */
  const [copied, setCopied] = useState(''), [code, setCode] = useState(null);
  async function buildSVG() {
    const m = Math.round(st.pitch), W = Math.ceil(grid.width + 2 * m), H = Math.ceil(grid.height + 2 * m), ex = v.export;
    const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">`, `<g id="Dot field">`];
    if (ex.background) o.push(`<rect id="Background" width="${W}" height="${H}" fill="${C.background}"/>`);
    if (backD) o.push(`<path id="Grain" d="${backD}" fill="${B.colour}"/>`);
    const paintAttr = C.style === 'outline' ? `fill="none" stroke="${C.dots}" stroke-width="${C.outlineWidth}" stroke-linejoin="round"` : `fill="${C.dots}"`;
    let d = merged.key === geoKey ? merged.d : null;
    if (d == null) d = await (mergeJob.current?.key === geoKey ? mergeJob.current : runMerge(geo, geoKey)).done;
    o.push(`<path id="Dots" transform="translate(${m} ${m})" fill-rule="evenodd" d="${d} ${geo.holes.join('')}" ${paintAttr}/>`);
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
              <button onClick={() => setDoc(d => ({ ...d, seed: (Math.random() * 1e9) | 0 }))}>Shuffle</button>
              <button onClick={loadSpiralTiles} title="Square tiles on a ragged spiral over a grainy blob">Spiral tiles look</button>
              <button className={doc.invert ? 'on' : ''} aria-pressed={doc.invert} onClick={() => setDoc(d => ({ ...d, invert: !d.invert }))}>Invert</button>
              {(doc.pattern === 'image' || st.sizeMode === 'image' || userImage) && <button onClick={() => fileRef.current.click()}>{userImage ? 'Replace image' : 'Upload image'}</button>}
              {userImage && <button className={doc.showPhoto ? 'on' : ''} aria-pressed={doc.showPhoto} onClick={() => setDoc(d => ({ ...d, showPhoto: !d.showPhoto }))}>Photo behind</button>}
              {userImage && <button onClick={() => { setUserImage(null); store.set('dot-field-image', null); }}>Remove image</button>}
              {editCount > 0 && <button onClick={clearEdits}>Clear {editCount} painted</button>}
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
            </div>
          </section>
          <Presets storeKey="studio-presets-dots" tool="dot-field" capture={capture} normalise={normalise} load={loadPreset} thumb={() => thumbnail(svg.current, C.background)} />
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
              <path d={merged.d + ' ' + holesD} fillRule="evenodd" fill="none" stroke={C.dots} strokeWidth={C.outlineWidth} strokeLinejoin="round" opacity={merged.key === geoKey ? 1 : 0.45} />
            )}
            {hover >= 0 && !st.fluid && <circle className="hovercell" cx={grid.cells[hover].x} cy={grid.cells[hover].y} r={st.pitch * 0.5} strokeWidth={Math.max(1, st.pitch / 14)} />}
          </svg>
          <div className="stat">{st.cols} × {st.rows} {st.layout === 'hex' ? 'hex ' : ''}{st.fluid ? 'field' : 'grid'} · {geo.count} dots{editCount ? ` · ${editCount} painted` : ''}</div>
          <div className="hint"><span>Click or drag to paint dots on and off</span><span>Shift-drag erases</span><span>{st.fluid ? 'Hold D, H or S and drag to tune size, hole, spacing' : 'Hold D or H and drag to tune size, hole'}</span></div>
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
