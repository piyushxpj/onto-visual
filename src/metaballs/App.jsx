import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { DialRoot, useDialKitController } from 'dialkit';
import 'dialkit/styles.css';
import { motion, AnimatePresence } from 'motion/react';
import { PATTERNS, FREE } from './patterns';
import { prepare, draw, framePath, toSVG, usesLinks } from './engine';
import { COLOURS, DIALS, DOC, HAS_SHAPES, NODES, design, dialConfig, mergeDials, keepMotion, motionsFor, normalise, sizesOf, SPEEDS, surprise, usesPath, usesSpeedMix } from './settings';
import { addDot, drawSpots, hasDot, removeDot, spotAt, stroke } from './drawing';
import { Presets } from '../presets';
import ExportSheet from './ExportSheet';

const EASE_OUT = [0.19, 1, 0.22, 1];
const KEY = 'metaballs-v1';
const HELP = {
  drift: 'Drops wander on their own. They join when they meet and let go as they part.',
  merge: 'Drops gather into one, hold, then grow apart again.',
  connect: 'Dots join up and let go again, in a ripple.',
  gather: 'The whole pattern runs into one big drop, then splits.',
  breathe: 'The joints get thinner, then thicker, all together.',
  appear: 'Dots pop in, join up, then disappear.',
};
const ON_PATH = {
  drift: 'Dots travel along the pattern’s own shape, joining and parting on the way.',
  merge: 'Neighbours slide together along the shape, hold, then part again.',
  gather: 'Every dot runs along the shape into one big drop, then back.',
};
/* the design left open last time picks up Structured; saved presets don't change */
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return normalise(v?.doc ? { ...v, doc: { path: 'on', ...v.doc } } : v); } catch { return normalise(null); } };
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const seed = () => (Math.random() * 1e9) | 0;

export default function App({ nav }) {
  const [start] = useState(load), [doc, setDoc] = useState(start.doc);
  /* dials that are hidden right now keep their last value here */
  const memo_ = useRef(start.dials);
  const [look, setLook] = useState(start.dials.look.style), [loose, setLoose] = useState(start.dials.shape.looseness);
  const shapes = HAS_SHAPES.has(doc.pattern), outline = look === 'outline', still = doc.mode === 'static', motionNow = still ? 'still' : doc.motion;
  const links = usesLinks({ pattern: doc.pattern, motion: motionNow, loose }), mine = doc.pattern === 'own', sizes = sizesOf(doc), mix = sizes === 'random', amount = doc.pattern !== 'duo' && (mine || !doc.nodes), dash = usesSpeedMix(doc.pattern, doc.motion, doc.nodes, doc.path), route = !still && usesPath(doc.pattern, doc.motion);
  const config = useMemo(() => dialConfig({ shapes, outline, motion: motionNow, links, amount, mix, dash }, memo_.current), [shapes, outline, motionNow, links, amount, mix, dash]);
  const dial = useDialKitController('Controls', config, { id: 'metaballs' });
  const dials = mergeDials(memo_.current, dial.values); memo_.current = dials;
  useEffect(() => { setLook(dials.look.style); }, [dials.look.style]);
  useEffect(() => { setLoose(dials.shape.looseness); }, [dials.shape.looseness]);

  const full = { doc, dials }, key = JSON.stringify(full);
  const d = useMemo(() => design(full), [key]);
  const g = useMemo(() => prepare(d), [d.pattern, d.shape, d.seed, d.amount, d.format, d.nodes, d.mix, d.own, d.path]);
  useEffect(() => { try { localStorage.setItem(KEY, key); } catch { /* storage unavailable */ } }, [key]);

  /* set everything at once: shown dials now, hidden ones through the memo */
  const pending = useRef(null);
  const apply = data => {
    const n = normalise({ doc: { ...doc, ...data.doc }, dials: mergeDials(memo_.current, data.dials) });
    pending.current = n.dials; memo_.current = n.dials; setLook(n.dials.look.style); setDoc({ ...n.doc, _t: (doc._t || 0) + 1 });
  };
  useEffect(() => { const v = pending.current; if (!v) return; pending.current = null; const t = setTimeout(() => { memo_.current = v; dial.setValues(shown(config, v)); }, 0); return () => clearTimeout(t); }, [doc._t]);

  const latest = useRef({}); // the pattern grid keeps old callbacks, so it calls through this
  /* change pattern, nodes or motion; each motion comes back at the speed it was last given */
  const go = patch => {
    const n = keepMotion({ ...doc, ...patch }); if (n.motion === doc.motion) { setDoc(n); return; }
    const speeds = { ...doc.speeds, [doc.motion]: dials.motion.speed };
    apply({ doc: { ...n, speeds }, dials: { motion: { ...dials.motion, speed: speeds[n.motion] ?? SPEEDS[n.motion] } } });
  };

  latest.current.go = go;

  /* ---------- drawing your own pattern ---------- */
  const [drawing, setDrawing] = useState(false), editing = mine && drawing, undo = useRef([]), drag = useRef(null), over = useRef(null), [, redraw] = useState(0);
  const setOwn = own => setDoc(q => ({ ...q, own })), remember = o => { undo.current = [...undo.current.slice(-49), o]; };
  const stepBack = () => { const o = undo.current.pop(); if (o) { setOwn(o); redraw(n => n + 1); } };
  const startDrawing = () => { if (!mine) undo.current = []; go({ pattern: 'own', nodes: 0 }); setDrawing(true); };
  const spot = e => { const b = canvas.current.getBoundingClientRect(); return spotAt(g, d.amount, ((e.clientX - b.left) / b.width) * g.W, ((e.clientY - b.top) / b.height) * g.H); };
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const pen = editing ? {
    onPointerDown: e => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const s = spot(e); drag.current = { from: s, at: s, before: doc.own, own: doc.own, moved: false }; },
    onPointerMove: e => {
      const s = spot(e), k = drag.current; if (!same(s, over.current)) { over.current = s; if (!k) paint(); }
      if (!k || same(s, k.at)) return; k.own = stroke(k.own, k.at, s, k.before); k.at = s; k.moved = true; setOwn(k.own);
    },
    onPointerUp: () => { const k = drag.current; drag.current = null; if (!k) return; remember(k.before); if (!k.moved) setOwn(hasDot(k.before, k.from) ? removeDot(k.before, k.from) : addDot(k.before, k.from)); },
    onPointerCancel: () => { const k = drag.current; drag.current = null; if (k) setOwn(k.before); },
    onPointerLeave: () => { over.current = null; paint(); },
  } : {};
  useEffect(() => {
    if (!editing) return; const k = e => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); stepBack(); } };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  });
  /* while drawing, show the drawing itself: once, still, exactly on the grid */
  const sketch = useMemo(() => { if (!editing) return null; const q = { ...d, motion: 'still', loose: 0, mix: d.mix, own: { ...d.own, tiles: 1 } }; return { d: q, g: prepare(q) }; }, [editing, d]);

  /* ---------- playback ---------- */
  const box = useRef(null), canvas = useRef(null), scrub = useRef(null), live = useRef({}), u = useRef(0);
  const [playing, setPlaying] = useState(() => !calm()), [exporting, setExporting] = useState(false);
  live.current = { g, d, sketch };
  const moving = !still, run = playing && moving && !exporting && !editing;
  const paint = () => { const c = canvas.current, q = live.current.sketch; if (!c?.width) return; if (q) { draw(c.getContext('2d'), c.width, q.g, q.d, 0); drawSpots(c.getContext('2d'), c.width, q.g, q.d.amount, q.d.color, over.current); return; } draw(c.getContext('2d'), c.width, live.current.g, live.current.d, live.current.d.motion === 'still' ? 0 : u.current); if (scrub.current) scrub.current.value = u.current; };
  useEffect(() => {
    const fit = () => {
      const b = box.current.getBoundingClientRect(), { W, H } = live.current.g, k = Math.max(.05, Math.min((b.width - 64) / W, (b.height - 28 - 72) / H)), c = canvas.current, q = Math.min(2, window.devicePixelRatio || 1);
      c.style.width = Math.floor(W * k) + 'px'; c.style.height = Math.floor(H * k) + 'px'; c.width = Math.floor(W * k * q); c.height = Math.floor(H * k * q); paint();
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(box.current); return () => ro.disconnect();
  }, [g.W, g.H]);
  useEffect(() => { if (!run) paint(); }, [g, d, run, sketch]);
  useEffect(() => {
    if (!run) return; let id, last = performance.now();
    const tick = t => { const dt = Math.min(.1, (t - last) / 1000); last = t; u.current = (u.current + dt / live.current.d.loop) % 1; paint(); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id);
  }, [run]);
  useEffect(() => {
    const onKey = e => { if (e.code !== 'Space' || exporting || !moving || /INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement?.tagName) || document.activeElement?.closest?.('.dialkit-root')) return; e.preventDefault(); setPlaying(p => !p); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });

  /* ---------- header actions ---------- */
  const [armed, setArmed] = useState(false), armT = useRef(0), [copied, setCopied] = useState('');
  const reset = () => { clearTimeout(armT.current); if (!armed) { setArmed(true); armT.current = setTimeout(() => setArmed(false), 3000); return; } setArmed(false); apply({ doc: { ...DOC, own: doc.own }, dials: DIALS }); setDrawing(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(toSVG(g, d, moving ? u.current : 0)); setCopied('Copied, paste in Figma'); } catch { setCopied('Copy was blocked'); } setTimeout(() => setCopied(''), 1800); };
  const thumb = async () => { const c = document.createElement('canvas'); c.width = 480; c.height = 300; const t = c.getContext('2d'), k = Math.max(480 / g.W, 300 / g.H); t.fillStyle = d.background; t.fillRect(0, 0, 480, 300); const s = document.createElement('canvas'); s.width = Math.round(g.W * k); s.height = Math.round(g.H * k); draw(s.getContext('2d'), s.width, g, d, 0); t.drawImage(s, (480 - s.width) / 2, (300 - s.height) / 2); return c.toDataURL('image/webp', .8); };
  const label = copied || 'Copy SVG for Figma';

  return (
    <div className="app mb">
      <header>
        <div className="logo">{nav}</div>
        <button className={armed ? 'danger' : ''} onClick={reset} onBlur={() => setArmed(false)}>{armed ? 'Click again to reset' : 'Reset'}</button>
        <button className="copy opt" onClick={copy}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={label} initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }} transition={{ duration: .2, ease: EASE_OUT }}>{label}</motion.span>
          </AnimatePresence>
        </button>
        <button className="pri" onClick={() => setExporting(true)}>Export</button>
      </header>
      <main>
        <aside>
          <section className="top make">
            <div className="seg" role="group" aria-label="What to make">
              {[['animate', 'Animate'], ['static', 'Static']].map(([k, t]) => (
                <button key={k} aria-pressed={doc.mode === k} className={doc.mode === k ? 'on' : ''} onClick={() => { setDoc(q => ({ ...q, mode: k })); if (k === 'animate') setPlaying(true); }}>
                  {doc.mode === k && <motion.span layoutId="mb-mode" className="pill" transition={{ type: 'spring', visualDuration: .25, bounce: 0 }} />}<span className="lbl">{t}</span>
                </button>
              ))}
            </div>
          </section>
          <section className="top">
            <h3>Pattern</h3>
            <PatternGrid value={doc.pattern} onChange={pattern => { setDrawing(false); latest.current.go({ pattern }); }} />
            <div className="acts two">
              <button onClick={() => setDoc(q => ({ ...q, seed: seed() }))} title="Same settings, new arrangement">{still ? 'New pattern' : 'Shuffle'}</button>
              <button onClick={() => { setDrawing(false); apply(surprise(doc.mode)); }} title="Random pattern, settings and colours">Surprise me</button>
            </div>
            <button className={'mine' + (mine ? ' on' : '')} aria-pressed={mine} onClick={startDrawing}><Pencil />Draw your own</button>
          </section>
          {mine && <section className="top own">
            <h3>Your pattern</h3>
            <p className="help">{editing ? 'Drag across the dots to draw a joined line. Click to add or remove one dot. Drag along a joint to remove it.' : doc.own.n.length ? 'Press Edit to change your drawing.' : 'Nothing drawn yet. Press Edit to start.'}</p>
            <div className="acts">
              <button className={editing ? 'pri' : ''} onClick={() => setDrawing(q => !q)}>{editing ? 'Done' : 'Edit'}</button>
              <button disabled={!editing || !undo.current.length} onClick={stepBack}>Undo</button>
              <button disabled={!editing || !doc.own.n.length} onClick={() => { remember(doc.own); setOwn({ ...doc.own, n: [], e: [] }); }}>Clear</button>
            </div>
            <Pick label="Repeat it" id="mb-tiles" value={doc.own.tiles} set={k => { setOwn({ ...doc.own, tiles: k }); setDrawing(false); }} list={[[1, 'Once'], [2, '2 × 2'], [3, '3 × 3']]} />
          </section>}
          <section className="top two-up">
            <h3>Dot sizes</h3>
            <Pick label="Dot sizes" id="mb-sizes" value={sizes} set={k => setDoc(q => ({ ...q, sizes: k }))} list={[['equal', 'Equal'], ['random', 'Random']]} />
          </section>
          {doc.pattern !== 'duo' && !mine && <section className="top nodes">
            <h3>Nodes</h3>
            <div className="seg" role="group" aria-label="Number of nodes">
              {NODES.map(([k, t]) => (
                <button key={k} aria-pressed={doc.nodes === k} className={doc.nodes === k ? 'on' : ''} onClick={() => go({ nodes: k })}>
                  {doc.nodes === k && <motion.span layoutId="mb-nodes" className="pill" transition={{ type: 'spring', visualDuration: .25, bounce: 0 }} />}<span className="lbl">{t}</span>
                </button>
              ))}
            </div>
            <p className="help">{doc.nodes ? `Just ${doc.nodes} nodes, large and centred.` : 'The whole pattern.'}</p>
          </section>}
          {!still && <section className="top">
            <h3>Motion</h3>
            <div className="seg" role="group" aria-label="Motion">
              {motionsFor(doc.pattern, doc.nodes, doc.path).map(([k, t]) => (
                <button key={k} aria-pressed={doc.motion === k} className={doc.motion === k ? 'on' : ''} onClick={() => { go({ motion: k }); if (k !== doc.motion) { u.current = 0; setPlaying(true); } }}>
                  {doc.motion === k && <motion.span layoutId="mb-motion" className="pill" transition={{ type: 'spring', visualDuration: .25, bounce: 0 }} />}<span className="lbl">{t}</span>
                </button>
              ))}
            </div>
            {route && <Pick label="How the dots move" id="mb-path" value={doc.path} set={path => go({ path })} list={[['on', 'Structured'], ['free', 'Unstructured']]} />}
            <p className="help">{(route && doc.path === 'on' ? ON_PATH : HELP)[doc.motion]}</p>
          </section>}
          <section className="top">
            <h3>Colours</h3>
            <div className="chips" role="group" aria-label="Colour pairs">
              {COLOURS.map(([b, p]) => { const on = b === d.background.toUpperCase() && p === d.color.toUpperCase(); return (
                <button key={b + p} aria-label={`Background ${b}, pattern ${p}`} aria-pressed={on} className={on ? 'on' : ''} onClick={() => dial.setValues({ look: { background: b, pattern: p } })}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill={b} /><path d={CHIP} fill={p} /></svg>
                </button>); })}
            </div>
          </section>
          <Dials />
          <Presets storeKey="studio-presets-metaballs" tool="metaballs" capture={() => normalise(full)} normalise={normalise} load={apply} thumb={thumb} />
        </aside>
        <div className="stage" ref={box}>
          <canvas ref={canvas} {...pen} className={editing ? 'pen' : ''} role="img" aria-label={`${mine ? 'your own' : doc.pattern} pattern, ${still ? 'still' : doc.motion + ' motion'}`} />
          {editing && !doc.own.n.length && <p className="hint">Drag across the dots to draw</p>}
          {moving && !editing && (
            <div className="transport">
              <button onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause /> : <Play />}</button>
              <input ref={scrub} type="range" min="0" max="0.999" step="0.001" defaultValue="0" aria-label="Place in the loop" onPointerDown={() => setPlaying(false)} onChange={e => { setPlaying(false); u.current = +e.target.value; paint(); }} />
              <span>{d.loop}s</span>
            </div>
          )}
        </div>
      </main>
      <AnimatePresence>{exporting && <ExportSheet g={g} d={d} at={moving ? u.current : 0} onClose={() => setExporting(false)} />}</AnimatePresence>
    </div>
  );
}

/* only the values whose dials exist in this config */
const shown = (config, v) => Object.fromEntries(Object.entries(config).map(([k, f]) => [k, Object.fromEntries(Object.keys(f).map(q => [q, v[k][q]]))]));

const mini = { format: 'square', shape: 'loop', seed: 7, size: 50, fluidity: 45, links: 100, strength: 0, motion: 'still' };
const CHIP = framePath({ W: 24, H: 24, p: 6.4, pieces: [{ n: [[7.5, 16.5], [12, 12], [16.5, 7.5]], e: [[0, 1], [1, 2]], ph: [0, 0, 0], rnd: [0, 0] }], wrap: [0, 0] }, mini, 0);
const PatternGrid = memo(function PatternGrid({ value, onChange }) {
  const pics = useMemo(() => PATTERNS.map(([id]) => { const q = { ...mini, pattern: id, amount: FREE.has(id) ? (id === 'drops' ? 6 : 9) : ['burst', 'spiral', 'rings', 'square'].includes(id) ? 9 : 8 }; return framePath(prepare(q), q, 0); }), []);
  return (
    <div className="pats" role="group" aria-label="Pattern">
      {PATTERNS.map(([id, label], i) => (
        <button key={id} aria-pressed={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>
          <svg viewBox="0 0 1080 1080" aria-hidden="true"><path d={pics[i]} fill="currentColor" /></svg><span>{label}</span>
        </button>
      ))}
    </div>
  );
}, (a, b) => a.value === b.value);
const Dials = memo(function Dials() { return <div className="dials"><DialRoot mode="inline" productionEnabled theme="light" /></div>; });
const Pick = ({ label, id, value, set, list }) => (
  <div className="seg" role="group" aria-label={label}>
    {list.map(([k, t]) => (
      <button key={k} aria-pressed={value === k} className={value === k ? 'on' : ''} onClick={() => set(k)}>
        {value === k && <motion.span layoutId={id} className="pill" transition={{ type: 'spring', visualDuration: .25, bounce: 0 }} />}<span className="lbl">{t}</span>
      </button>
    ))}
  </div>
);
const Pencil = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 13.5l.7-3L10.7 3a1.4 1.4 0 0 1 2 0l.3.3a1.4 1.4 0 0 1 0 2l-7.5 7.5z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>;
const Play = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.4-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z" fill="currentColor" /></svg>;
const Pause = () => <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1" fill="currentColor" /><rect x="9.3" y="2.5" width="3.2" height="11" rx="1" fill="currentColor" /></svg>;
