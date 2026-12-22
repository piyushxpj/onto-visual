import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { toSVG } from './engine';
import { saveFile, toGIF, toMP4, toPNG } from './export';

const EASE_OUT = [0.19, 1, 0.22, 1], IN = { duration: .3, ease: EASE_OUT }, OUT = { duration: .15, ease: EASE_OUT };
const TYPES = [['mp4', 'MP4', 'Video for social, slides and websites.'], ['gif', 'GIF', 'Loops forever. Works in chat and email.'], ['png', 'PNG', 'A picture of the frame on screen.'], ['svg', 'SVG', 'Editable shapes of the frame on screen, for Figma.']];
const size = b => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');

export default function ExportSheet({ g, d, at, onClose }) {
  const still = d.motion === 'still', [type, setType] = useState(still ? 'png' : 'mp4'), [side, setSide] = useState(1080), [loops, setLoops] = useState(1);
  const [pct, setPct] = useState(null), [msg, setMsg] = useState(''), [file, setFile] = useState(null), job = useRef(null);
  const width = Math.round((side * g.W) / Math.min(g.W, g.H) / 2) * 2; // size is the shorter side
  useEffect(() => () => job.current?.abort(), []);
  const close = () => { job.current?.abort(); onClose(); };
  useEffect(() => { const k = e => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  useEffect(() => { setFile(null); setMsg(''); }, [type, side, loops]);

  const save = async f => {
    try { await saveFile(f.blob, f.name); setMsg(`Ready: ${f.name}, ${size(f.blob.size)}`); }
    catch (e) { setMsg(e?.message && !/abort|declin|cancel|denied/i.test(e.name + e.message) ? e.message : 'Not saved yet. Press Save file to try again.'); }
  };
  const go = async () => {
    if (file) { save(file); return; }
    const ctrl = new AbortController(); job.current = ctrl; setMsg(''); setPct(0);
    try {
      const o = { width, loops, signal: ctrl.signal, onProgress: v => setPct(v) };
      const blob = type === 'mp4' ? await toMP4(g, d, o) : type === 'gif' ? await toGIF(g, d, o) : type === 'png' ? await toPNG(g, d, at, o) : new Blob([toSVG(g, d, at)], { type: 'image/svg+xml' });
      const f = { blob, name: `metaballs-${d.pattern}${type === 'mp4' || type === 'gif' ? '-' + d.motion : ''}.${type}` };
      setFile(f); setPct(null); await save(f);
    } catch (e) { setPct(null); if (e.name !== 'AbortError') setMsg(e.message || 'Something went wrong. Please try again.'); }
  };
  const busy = pct != null, moving = type === 'mp4' || type === 'gif', even = v => Math.round(v / 2) * 2, H = even((width * g.H) / g.W);
  const Pick = ({ label, value, set, list }) => (
    <div className="row"><span>{label}</span><div className="seg" role="group" aria-label={label}>{list.map(([v, t]) => <button key={v} disabled={busy} aria-pressed={value === v} className={value === v ? 'on' : ''} onClick={() => set(v)}>{value === v && <span className="pill" />}<span className="lbl">{t}</span></button>)}</div></div>
  );
  return (
    <motion.div className="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: IN }} exit={{ opacity: 0, transition: OUT }} onPointerDown={e => e.target === e.currentTarget && !busy && close()}>
      <motion.div className="sheet mbx" role="dialog" aria-modal="true" aria-label="Export" initial={{ opacity: 0, scale: .96 }} animate={{ opacity: 1, scale: 1, transition: IN }} exit={{ opacity: 0, scale: .98, transition: OUT }}>
        <h2>Export</h2>
        <div className="types" role="group" aria-label="File type">
          {TYPES.map(([k, t, h]) => { const off = still && (k === 'mp4' || k === 'gif'); return <button key={k} disabled={busy || off} aria-pressed={type === k} className={type === k ? 'on' : ''} onClick={() => setType(k)}><b>{t}</b><small>{off ? 'Switch to Animate first.' : h}</small></button>; })}
        </div>
        {type !== 'svg' && Pick({ label: 'Size', value: side, set: setSide, list: [[540, 'Small'], [1080, 'Medium'], [1440, 'Large']] })}
        {type === 'mp4' && Pick({ label: 'Length', value: loops, set: setLoops, list: [1, 2, 4].map(n => [n, `${+(d.loop * n).toFixed(1)}s`]) })}
        <p className="help" role="status">{msg || (busy ? 'Drawing every frame. Keep this open.' : type === 'svg' ? `${g.W} × ${g.H}` : `${width} × ${H} px${moving ? `, ${type === 'mp4' ? d.loop * loops : d.loop} seconds, loops without a jump` : ''}`)}</p>
        <div className="prog" aria-hidden={!busy} style={{ opacity: busy ? 1 : 0 }}><i style={{ transform: `scaleX(${pct || 0})` }} /></div>
        <div className="acts"><button className="pri" onClick={go} disabled={busy}>{busy ? `${Math.round(pct * 100)}%` : file ? 'Save file' : `Export ${type.toUpperCase()}`}</button><button onClick={close}>{busy ? 'Cancel' : 'Close'}</button></div>
      </motion.div>
    </motion.div>
  );
}
