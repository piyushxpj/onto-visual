import { useEffect, useRef, useState } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldDescription, FieldGroup, FieldTitle } from '@/components/ui/field';
import { Progress } from '@/components/ui/progress';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Choice } from '../ui';
import { toSVG } from './engine';
import { saveFile, toGIF, toMP4, toPNG } from './export';

const TYPES = [['mp4', 'MP4', 'Video for social, slides and websites.'], ['gif', 'GIF', 'Loops forever. Works in chat and email.'], ['png', 'PNG', 'A picture of the frame on screen.'], ['svg', 'SVG', 'Editable shapes of the frame on screen, for Figma.']];
const size = b => (b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB');

export default function ExportSheet({ open, onClose, ...props }) {
  const busy = useRef(false); // a click outside must not throw away a half-drawn file
  return (
    <Dialog open={open} onOpenChange={(to, why) => { if (!to && !(busy.current && why?.reason === 'outside-press')) onClose(); }}>
      <DialogContent className="sm:max-w-lg"><ExportForm {...props} onClose={onClose} onBusy={b => { busy.current = b; }} /></DialogContent>
    </Dialog>
  );
}

function ExportForm({ g, d, at, onClose, onBusy }) {
  const still = d.motion === 'still', [type, setType] = useState(still ? 'png' : 'mp4'), [side, setSide] = useState(1080), [loops, setLoops] = useState(1);
  const [pct, setPct] = useState(null), [msg, setMsg] = useState(''), [file, setFile] = useState(null), job = useRef(null);
  const width = Math.round((side * g.W) / Math.min(g.W, g.H) / 2) * 2; // size is the shorter side
  useEffect(() => () => job.current?.abort(), []);
  const close = () => { job.current?.abort(); onClose(); };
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
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy]);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Export</DialogTitle>
        <DialogDescription>Choose a file type.</DialogDescription>
      </DialogHeader>
      <ToggleGroup aria-label="File type" variant="outline" disabled={busy} value={[type]} onValueChange={([k]) => k && setType(k)} className="grid w-full grid-cols-2">
        {TYPES.map(([k, t, h]) => { const off = still && (k === 'mp4' || k === 'gif'); return (
          <ToggleGroupItem key={k} value={k} disabled={busy || off} className="h-auto flex-col items-start gap-0.5 p-3 text-left whitespace-normal">
            {t}<span className="font-normal text-muted-foreground">{off ? 'Switch to Animate first.' : h}</span>
          </ToggleGroupItem>); })}
      </ToggleGroup>
      <FieldGroup className="gap-3">
        {type !== 'svg' && <Field orientation="horizontal"><FieldTitle className="flex-1">Size</FieldTitle><Choice label="Size" className="w-60" disabled={busy} value={side} onChange={setSide} options={[[540, 'Small'], [1080, 'Medium'], [1440, 'Large']]} /></Field>}
        {type === 'mp4' && <Field orientation="horizontal"><FieldTitle className="flex-1">Length</FieldTitle><Choice label="Length" className="w-60" disabled={busy} value={loops} onChange={setLoops} options={[1, 2, 4].map(n => [n, `${+(d.loop * n).toFixed(1)}s`])} /></Field>}
        <FieldDescription role="status">{msg || (busy ? 'Drawing every frame. Keep this open.' : type === 'svg' ? `${g.W} × ${g.H}` : `${width} × ${H} px${moving ? `, ${type === 'mp4' ? d.loop * loops : d.loop} seconds, loops without a jump` : ''}`)}</FieldDescription>
        <Progress value={Math.round((pct || 0) * 100)} aria-label="Export progress" className={cn(!busy && 'invisible')} />
      </FieldGroup>
      <DialogFooter>
        <Button variant="outline" onClick={close}>{busy ? 'Cancel' : 'Close'}</Button>
        <Button onClick={go} disabled={busy}>{busy ? `${Math.round(pct * 100)}%` : file ? 'Save file' : `Export ${type.toUpperCase()}`}</Button>
      </DialogFooter>
    </>
  );
}
