import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { DialRoot, useDialKitController } from 'dialkit';
import 'dialkit/styles.css';
import { PauseIcon, PencilIcon, PlayIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FieldDescription } from '@/components/ui/field';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from 'cn';
import { PATTERNS, FREE } from './patterns';
import { prepare, draw, framePath, toSVG, usesLinks } from './engine';
import { COLOURS, DIALS, DOC, HAS_SHAPES, NODES, design, dialConfig, idleDials, mergeDials, keepMotion, motionsFor, normalise, sizesOf, SPEEDS, surprise, usesPath, usesSpeedMix } from './settings';
import { addDot, drawSpots, hasDot, removeDot, spotAt, stroke } from './drawing';
import { Presets } from '../presets';
import { Choice, CopyButton, Section, STAGE, Studio } from '../ui';
import ExportSheet from './ExportSheet';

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
  const config = useMemo(() => dialConfig(still, memo_.current), [still]), idle = idleDials({ shapes, outline, motion: motionNow, links, amount, mix, dash }).join();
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
  const setOwn = own => setDoc(q => ({ ...q, own })), remember = o => { undo.current = [...undo.current.slice(-49), o]; redraw(n => n + 1); };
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
  const paint = () => { const c = canvas.current, q = live.current.sketch; if (!c?.width) return; if (q) { draw(c.getContext('2d'), c.width, q.g, q.d, 0); drawSpots(c.getContext('2d'), c.width, q.g, q.d.amount, q.d.color, over.current); return; } draw(c.getContext('2d'), c.width, live.current.g, live.current.d, live.current.d.motion === 'still' ? 0 : u.current); scrub.current?.(u.current); };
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
    <Studio nav={nav} scroll
      actions={<>
        <Button variant={armed ? 'destructive' : 'outline'} onClick={reset} onBlur={() => setArmed(false)}>{armed ? 'Click again to reset' : 'Reset'}</Button>
        <CopyButton variant="outline" onClick={copy} label={label} />
        <Button onClick={() => setExporting(true)}>Export</Button>
      </>}
      side={<>
        <Section>
          <Choice label="What to make" value={doc.mode} options={[['animate', 'Animate'], ['static', 'Static']]} onChange={mode => { setDoc(q => ({ ...q, mode })); if (mode === 'animate') setPlaying(true); }} />
        </Section>
        <Section title="Pattern">
          <PatternGrid value={doc.pattern} onChange={pattern => { setDrawing(false); latest.current.go({ pattern }); }} />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setDoc(q => ({ ...q, seed: seed() }))} title="Same settings, new arrangement">{still ? 'New pattern' : 'Shuffle'}</Button>
            <Button variant="outline" onClick={() => { setDrawing(false); apply(surprise(doc.mode)); }} title="Random pattern, settings and colours">Surprise me</Button>
            <Button variant={mine ? 'default' : 'outline'} className="col-span-2" aria-pressed={mine} onClick={startDrawing}><PencilIcon data-icon="inline-start" />Draw your own</Button>
          </div>
        </Section>
        {mine && <Section title="Your pattern">
          <FieldDescription>{editing ? 'Drag across the dots to draw a joined line. Click to add or remove one dot. Drag along a joint to remove it.' : doc.own.n.length ? 'Press Edit to change your drawing.' : 'Nothing drawn yet. Press Edit to start.'}</FieldDescription>
          <div className="grid grid-cols-3 gap-2">
            <Button variant={editing ? 'default' : 'outline'} onClick={() => setDrawing(q => !q)}>{editing ? 'Done' : 'Edit'}</Button>
            <Button variant="outline" disabled={!editing || !undo.current.length} onClick={stepBack}>Undo</Button>
            <Button variant="outline" disabled={!editing || !doc.own.n.length} onClick={() => { remember(doc.own); setOwn({ ...doc.own, n: [], e: [] }); }}>Clear</Button>
          </div>
          <Choice label="Repeat it" value={doc.own.tiles} onChange={k => { setOwn({ ...doc.own, tiles: k }); setDrawing(false); }} options={[[1, 'Once'], [2, '2 × 2'], [3, '3 × 3']]} />
        </Section>}
        <Section title="Dot sizes">
          <Choice label="Dot sizes" value={sizes} onChange={k => setDoc(q => ({ ...q, sizes: k }))} options={[['equal', 'Equal'], ['random', 'Random']]} />
        </Section>
        {doc.pattern !== 'duo' && !mine && <Section title="Nodes">
          <Choice label="Number of nodes" value={doc.nodes} onChange={nodes => go({ nodes })} options={NODES} />
          <FieldDescription>{doc.nodes ? `Just ${doc.nodes} nodes, large and centred.` : 'The whole pattern.'}</FieldDescription>
        </Section>}
        {!still && <Section title="Motion">
          <Choice label="Motion" value={doc.motion} options={motionsFor(doc.pattern, doc.nodes, doc.path)} columns={3} onChange={k => { go({ motion: k }); u.current = 0; setPlaying(true); }} />
          {route && <Choice label="How the dots move" value={doc.path} onChange={path => go({ path })} options={[['on', 'Structured'], ['free', 'Unstructured']]} />}
          <FieldDescription>{(route && doc.path === 'on' ? ON_PATH : HELP)[doc.motion]}</FieldDescription>
        </Section>}
        <Section title="Colours">
          <ColourGrid value={[d.background, d.color].join().toUpperCase()} onChange={([background, pattern]) => dial.setValues({ look: { background, pattern } })} />
        </Section>
        <Dials idle={idle} />
        <Presets storeKey="studio-presets-metaballs" tool="metaballs" capture={() => normalise(full)} normalise={normalise} load={apply} thumb={thumb} />
      </>}>
      <div className={cn(STAGE, 'grid place-items-center bg-muted pb-18')} ref={box}>
        <canvas ref={canvas} {...pen} className={cn('block shadow-md', editing && 'cursor-crosshair touch-none')} role="img" aria-label={`${mine ? 'your own' : doc.pattern} pattern, ${still ? 'still' : doc.motion + ' motion'}`} />
        {editing && !doc.own.n.length && <Badge variant="secondary" className="pointer-events-none absolute bottom-6">Drag across the dots to draw</Badge>}
        {moving && !editing && (
          <div className="absolute bottom-3 flex w-90 max-w-[calc(100%-2rem)] items-center gap-3 rounded-xl bg-popover p-2 pr-4 text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Button size="icon" onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <PauseIcon /> : <PlayIcon />}</Button>
            <Scrub to={scrub} onChange={v => { setPlaying(false); u.current = v; paint(); }} />
            <span className="text-sm text-muted-foreground tabular-nums">{d.loop}s</span>
          </div>
        )}
      </div>
      <ExportSheet open={exporting} g={g} d={d} at={moving ? u.current : 0} onClose={() => setExporting(false)} />
    </Studio>
  );
}

/* the place in the loop; it keeps its own state so that a playing canvas doesn't redraw the whole sidebar */
function Scrub({ to, onChange }) {
  const [v, set] = useState(0);
  useEffect(() => { to.current = q => set(Math.round(q * 1000) / 1000); return () => { to.current = null; }; }, [to]);
  return <><span id="mb-scrub" className="sr-only">Place in the loop</span><Slider aria-labelledby="mb-scrub" min={0} max={.999} step={.001} value={[v]} onValueChange={q => onChange(Array.isArray(q) ? q[0] : q)} /></>;
}

/* only the values whose dials exist in this config */
const shown = (config, v) => Object.fromEntries(Object.entries(config).map(([k, f]) => [k, Object.fromEntries(Object.keys(f).map(q => [q, v[k][q]]))]));

const mini = { format: 'square', shape: 'loop', seed: 7, size: 50, fluidity: 45, links: 100, strength: 0, motion: 'still' };
const CHIP = framePath({ W: 24, H: 24, p: 6.4, pieces: [{ n: [[7.5, 16.5], [12, 12], [16.5, 7.5]], e: [[0, 1], [1, 2]], ph: [0, 0, 0], rnd: [0, 0] }], wrap: [0, 0] }, mini, 0);
/* a toggle that is a picture: no padding, and a ring when it is the chosen one */
const TILE = 'h-auto min-w-0 p-0 aria-pressed:bg-transparent aria-pressed:ring-2 aria-pressed:ring-primary';
const PatternGrid = memo(function PatternGrid({ value, onChange }) {
  const pics = useMemo(() => PATTERNS.map(([id]) => { const q = { ...mini, pattern: id, amount: FREE.has(id) ? (id === 'drops' ? 6 : 9) : ['burst', 'spiral', 'rings', 'square'].includes(id) ? 9 : 8 }; return framePath(prepare(q), q, 0); }), []);
  return (
    <ToggleGroup aria-label="Pattern" variant="outline" value={[value]} onValueChange={([id]) => id && onChange(id)} className="grid w-full grid-cols-4">
      {PATTERNS.map(([id, label], i) => (
        <ToggleGroupItem key={id} value={id} className={cn(TILE, 'flex-col gap-0 overflow-hidden text-xs font-normal')}>
          <svg viewBox="0 0 1080 1080" aria-hidden="true" className="size-full"><path d={pics[i]} fill="currentColor" /></svg><span className="pt-1 pb-1.5">{label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}, (a, b) => a.value === b.value);
const ColourGrid = ({ value, onChange }) => (
  <ToggleGroup aria-label="Colour pairs" value={[value]} onValueChange={([v]) => { const hit = COLOURS.find(c => c.join() === v); if (hit) onChange(hit); }} className="grid w-full grid-cols-10 gap-1.5">
    {COLOURS.map(([b, p]) => (
      <ToggleGroupItem key={b + p} value={[b, p].join()} aria-label={`Background ${b}, pattern ${p}`} className={cn(TILE, 'rounded-md')}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full rounded-md ring-1 ring-foreground/15"><rect width="24" height="24" fill={b} /><path d={CHIP} fill={p} /></svg>
      </ToggleGroupItem>
    ))}
  </ToggleGroup>
);
/* DialKit has no disabled state, so the rows named in `idle` are made inert from outside; folders add their rows again when they open */
const Dials = memo(function Dials({ idle }) {
  const box = useRef(null);
  useEffect(() => {
    const off = new Set(idle.split(',')), mark = () => box.current.querySelectorAll('.dialkit-slider-wrapper, .dialkit-select-row').forEach(row => {
      const no = off.has(row.querySelector('.dialkit-slider-label, .dialkit-select-label')?.textContent); if (row.inert !== no) row.inert = no;
    });
    mark(); const see = new MutationObserver(mark); see.observe(box.current, { childList: true, subtree: true }); return () => see.disconnect();
  }, [idle]);
  return <div ref={box} className="dials flat border-b"><DialRoot mode="inline" productionEnabled theme="light" /></div>;
});
