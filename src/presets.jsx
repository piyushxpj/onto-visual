import { useEffect, useRef, useState } from 'react';
import { XIcon } from 'lucide-react';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldDescription } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Section } from './ui';

/* ---------- Presets: whole-design snapshots, saved in this browser ----------
 * A preset holds everything needed to get a design back exactly: the pattern, every dial,
 * and the canvas itself (node graph, painted dots…), plus a small thumbnail so you can
 * recognise it. The host tool supplies `capture()` → plain data and `load(data)`.
 * Stored in localStorage under `storeKey`; Export/Import move them between browsers. */

const VERSION = 1;
const read = key => {
  try { const v = JSON.parse(localStorage.getItem(key)); if (v && Array.isArray(v.items)) return v; } catch { /* corrupt or unavailable */ }
  return null;
};
const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const stable = d => JSON.stringify(d);

/* DialKit keeps values as flat "folder.control" paths; turn them back into nested objects */
export function unflatten(flat) {
  const out = {};
  for (const [path, v] of Object.entries(flat || {})) {
    if (path.endsWith('.__mode')) continue;
    const parts = path.split('.'); let o = out;
    parts.slice(0, -1).forEach(p => { o = o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}; });
    o[parts[parts.length - 1]] = v;
  }
  return out;
}

/* Rasterise the live canvas into a small picture for the preset card */
export async function thumbnail(svgEl, bg, w = 240, h = 150) {
  if (!svgEl) return '';
  try {
    const c = svgEl.cloneNode(true);
    c.querySelectorAll('.selring,.seledge,.rsz,.hovercell,.hit,.ehit,foreignObject').forEach(n => n.remove());
    c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    c.setAttribute('width', w * 2); c.setAttribute('height', h * 2);
    c.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(c)], { type: 'image/svg+xml' }));
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2;
    const g = cv.getContext('2d'); g.fillStyle = bg || '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    URL.revokeObjectURL(url);
    return cv.toDataURL('image/webp', 0.8);
  } catch { return ''; }
}

export function Presets({ storeKey, tool, capture, load, thumb, migrate, normalise = d => d }) {
  const [state, setState] = useState(() => {
    const s = read(storeKey);
    if (s) return s;
    const items = (migrate?.() || []).map(p => ({ id: uid(), created: Date.now(), updated: Date.now(), thumb: '', ...p }));
    return { version: VERSION, active: null, items };
  });
  const [msg, setMsg] = useState('');
  const save = next => {
    setState(next);
    try { localStorage.setItem(storeKey, JSON.stringify(next)); setMsg(''); }
    catch { setMsg('Browser storage is full. Export your presets, then delete a few.'); }
  };

  const active = state.items.find(p => p.id === state.active) || null;
  const current = capture();
  const dirty = !active || stable(normalise(active.data)) !== stable(normalise(current));
  const [name, setName] = useState(active?.name || '');
  useEffect(() => { setName(active?.name || ''); }, [active?.id]);

  const flash = t => { setMsg(t); clearTimeout(flash.t); flash.t = setTimeout(() => setMsg(''), 1800); };
  const nextName = () => { let n = state.items.length + 1; while (state.items.some(p => p.name === `Design ${n}`)) n++; return `Design ${n}`; };

  async function saveCurrent(asNew) {
    const pic = await thumb();
    const now = Date.now();
    if (active && !asNew) {
      const nm = name.trim() || active.name;
      save({ ...state, items: state.items.map(p => (p.id === active.id ? { ...p, name: nm, data: current, thumb: pic || p.thumb, updated: now } : p)) });
      setName(nm); flash(`Saved “${nm}”`);
    } else {
      let nm = name.trim();
      if (!nm || (active && nm === active.name)) nm = active ? `${active.name} copy` : nextName();
      const p = { id: uid(), name: nm, data: current, thumb: pic, created: now, updated: now };
      save({ ...state, active: p.id, items: [...state.items, p] });
      setName(nm); flash(`Saved “${nm}”`);
    }
  }
  const rename = () => {
    if (!active) return;
    const nm = name.trim();
    if (!nm) { setName(active.name); return; }
    if (nm !== active.name) save({ ...state, items: state.items.map(p => (p.id === active.id ? { ...p, name: nm } : p)) });
  };

  /* clicking a card with unsaved changes asks once ("Discard changes?") before replacing them */
  const [armed, setArmed] = useState(null);
  const armT = useRef(0);
  const pick = p => {
    if (p.id === state.active && !dirty) return;
    if (dirty && current && armed !== p.id && (active || state.items.length)) {
      setArmed(p.id); clearTimeout(armT.current); armT.current = setTimeout(() => setArmed(null), 2500); return;
    }
    setArmed(null);
    save({ ...state, active: p.id });
    load(p.data);
  };
  const [delArmed, setDelArmed] = useState(null);
  const del = (e, p) => {
    e.stopPropagation();
    if (delArmed !== p.id) { setDelArmed(p.id); clearTimeout(armT.current); armT.current = setTimeout(() => setDelArmed(null), 2500); return; }
    setDelArmed(null);
    save({ ...state, active: state.active === p.id ? null : state.active, items: state.items.filter(x => x.id !== p.id) });
  };

  const fileRef = useRef(null);
  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ tool, version: VERSION, presets: state.items }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${tool}-presets.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const importFile = e => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const j = JSON.parse(r.result);
        if (j.tool && j.tool !== tool) { flash(`That file holds ${j.tool} presets`); return; }
        const incoming = (j.presets || []).filter(p => p && p.data && p.name).map(p => ({ ...p, id: state.items.some(x => x.id === p.id) ? uid() : p.id || uid() }));
        save({ ...state, items: [...state.items, ...incoming] }); flash(`Imported ${incoming.length} preset${incoming.length === 1 ? '' : 's'}`);
      } catch { flash('Not a presets file'); }
    };
    r.readAsText(f);
  };

  return (
    <Section title="Presets" className="relative">
      <Badge variant={dirty ? 'outline' : 'secondary'} className="absolute top-4 right-4">{active ? (dirty ? 'Unsaved changes' : 'Saved') : 'Not saved yet'}</Badge>
      <div className="flex gap-2">
        <Input value={name} placeholder={active ? active.name : nextName()} aria-label="Preset name"
          onChange={e => setName(e.target.value)} onBlur={rename}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (active && !dirty) { rename(); e.currentTarget.blur(); } else saveCurrent(false); } if (e.key === 'Escape') { setName(active?.name || ''); e.currentTarget.blur(); } }} />
        <Button onClick={() => saveCurrent(false)} disabled={!!active && !dirty && name.trim() === active.name} title={active ? 'Overwrite this preset with the current design' : 'Save the current design as a preset'}>{active ? 'Save' : 'Save preset'}</Button>
        {active && <Button variant="outline" onClick={() => saveCurrent(true)} title="Keep this preset and save the current design as a new one">Save as new</Button>}
      </div>
      {state.items.length > 0 && (
        <ul className="-m-1 grid max-h-75 grid-cols-2 gap-2 overflow-y-auto p-1">
          {state.items.map(p => (
            <li key={p.id} className="group/preset relative">
              <Button variant="outline" aria-pressed={p.id === state.active} title={`Load “${p.name}”`} onClick={() => pick(p)}
                className="h-auto w-full flex-col items-stretch gap-0 overflow-hidden p-0 aria-pressed:ring-2 aria-pressed:ring-primary">
                <span className="relative grid aspect-8/5 place-items-center bg-muted text-xs text-muted-foreground">
                  {p.thumb ? <img src={p.thumb} alt="" className="size-full object-cover" /> : 'No preview'}
                  {armed === p.id && <span className="absolute inset-0 grid place-content-center bg-foreground/80 text-background">Discard changes?<br />Click again</span>}
                </span>
                <span className="truncate px-2 py-1.5 text-left text-xs">{p.name}</span>
              </Button>
              <Button variant={delArmed === p.id ? 'destructive' : 'outline'} size={delArmed === p.id ? 'xs' : 'icon-xs'} onClick={e => del(e, p)} aria-label={`Delete ${p.name}`} title={delArmed === p.id ? 'Click again to delete' : 'Delete'}
                className={cn('absolute top-1 right-1 bg-background transition-opacity hover:bg-background', delArmed !== p.id && 'opacity-0 group-hover/preset:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100')}>
                {delArmed === p.id ? 'Delete?' : <XIcon />}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={exportAll} disabled={!state.items.length}>Export</Button>
        <Button variant="outline" size="sm" onClick={() => fileRef.current.click()}>Import</Button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importFile} />
        {msg && <FieldDescription role="status">{msg}</FieldDescription>}
      </div>
    </Section>
  );
}
