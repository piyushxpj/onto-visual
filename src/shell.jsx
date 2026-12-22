import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import FluidNodes from './App';
import DotField from './dots/App';
import Metaballs from './metaballs/App';

/* One studio, three tools. The switcher sits where each tool's logo was.
 * Only the active tool is mounted, so the DialKit panel shows one tool's controls at a time;
 * each tool already saves its own work in localStorage, so switching loses nothing but undo history.
 * The URL hash (#fluid-nodes / #dot-field / #metaballs) says which tool is open, so a link can open either. */
const TOOLS = [
  { id: 'fluid-nodes', label: 'Fluid nodes', title: 'Shape Studio · Fluid nodes', App: FluidNodes, Icon: FluidMark },
  { id: 'dot-field', label: 'Dot field', title: 'Shape Studio · Dot field', App: DotField, Icon: DotMark },
  { id: 'metaballs', label: 'Metaballs', title: 'Shape Studio · Metaballs', App: Metaballs, Icon: MetaMark },
];
const KEY = 'studio-tool';
const valid = id => TOOLS.some(t => t.id === id);
function initial() {
  const h = location.hash.slice(1);
  if (valid(h)) return h;
  try { const s = localStorage.getItem(KEY); if (valid(s)) return s; } catch { /* storage blocked */ }
  return valid(window.__DEFAULT_TOOL) ? window.__DEFAULT_TOOL : TOOLS[0].id;
}

export default function Shell() {
  const [tool, setTool] = useState(initial);
  useEffect(() => {
    const onHash = () => { const h = location.hash.slice(1); if (valid(h)) setTool(h); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    try { localStorage.setItem(KEY, tool); } catch { /* storage blocked */ }
    if (location.hash.slice(1) !== tool) history.replaceState(null, '', '#' + tool);
    document.title = TOOLS.find(t => t.id === tool).title;
  }, [tool]);

  const { App } = TOOLS.find(t => t.id === tool);
  return <App key={tool} nav={<ToolTabs tool={tool} onChange={setTool} />} />;
}

/* Agentic TabGroup, segmented style: mono uppercase labels, white raised indicator that slides */
function ToolTabs({ tool, onChange }) {
  const onKey = e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TOOLS.findIndex(t => t.id === tool), n = TOOLS[(i + (e.key === 'ArrowRight' ? 1 : TOOLS.length - 1)) % TOOLS.length];
    onChange(n.id); e.preventDefault();
    requestAnimationFrame(() => document.getElementById('tool-' + n.id)?.focus());
  };
  return (
    <div className="tools" role="tablist" aria-label="Tool" onKeyDown={onKey}>
      {TOOLS.map(({ id, label, Icon }) => {
        const on = id === tool;
        return (
          <button key={id} id={'tool-' + id} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} className={on ? 'on' : ''} onClick={() => onChange(id)}>
            {on && <motion.span layoutId="tool-pill" className="pill" transition={{ type: 'spring', visualDuration: 0.25, bounce: 0 }} />}
            <Icon />
            <span className="lbl">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

function FluidMark() {
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" className="tmark">
      <path fill="currentColor" d="M3 1h7a3 3 0 0 1 3 3v1.2c0 .9.7 1.6 1.6 1.6H21a3 3 0 0 1 0 6h-7a3 3 0 0 1-3-3V9.6c0-.9-.7-1.6-1.6-1.6H3a3 3 0 0 1 0-6z" />
    </svg>
  );
}
function MetaMark() {
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" className="tmark">
      <path fill="currentColor" d="M5 1.6a4 4 0 0 1 3.3 1.8 4.4 4.4 0 0 0 7.4 0A4 4 0 1 1 15.7 8a4.4 4.4 0 0 0-7.4 0A4 4 0 1 1 5 1.6z" transform="translate(0 2.4)" />
    </svg>
  );
}
function DotMark() {
  return (
    <svg viewBox="0 0 24 16" aria-hidden="true" className="tmark">
      {[[4, 4], [12, 4], [20, 4], [12, 12], [20, 12]].map(([x, y]) => <circle key={x + ',' + y} cx={x} cy={y} r="2.6" fill="none" stroke="currentColor" strokeWidth="2.2" />)}
    </svg>
  );
}
