import { useState } from 'react';
import { cn } from 'cn';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { framePath } from './metaballs/engine';
import { pairsOf, setOf, SETS } from './colour-sets';


/* three joined dots */
const CHIP = framePath({ W: 24, H: 24, p: 6.4, pieces: [{ n: [[7.5, 16.5], [12, 12], [16.5, 7.5]], e: [[0, 1], [1, 2]], ph: [0, 0, 0], rnd: [0, 0] }], wrap: [0, 0] }, { shape: 'loop', size: 50, fluidity: 45, links: 100, strength: 0, motion: 'still' }, 0);
/* a toggle that is a picture: no padding, and a ring when it is the chosen one */
export const TILE = 'h-auto min-w-0 p-0 aria-pressed:bg-transparent aria-pressed:ring-2 aria-pressed:ring-primary';

/* [background, colour] pairs as small pictures */
export function ColourGrid({ label, pairs, value, onChange }) {
  return (
    <ToggleGroup aria-label={label} value={[value.join().toUpperCase()]} onValueChange={([v]) => { const hit = pairs.find(c => c.join() === v); if (hit) onChange(hit); }} className="grid w-full grid-cols-10 gap-1.5">
      {pairs.map(([b, p]) => (
        <ToggleGroupItem key={b + p} value={[b, p].join()} aria-label={`Background ${b}, pattern ${p}`} className={cn(TILE, 'rounded-md')}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="size-full rounded-md ring-1 ring-foreground/15"><rect width="24" height="24" fill={b} /><path d={CHIP} fill={p} /></svg>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const bands = ([, ...q]) => `linear-gradient(90deg, ${q.map((c, i) => `${c} ${i * 100 / q.length}% ${(i + 1) * 100 / q.length}%`).join(', ')})`;
const Name = ({ set }) => <><span aria-hidden="true" className="h-5 w-20 shrink-0 rounded-md ring-1 ring-foreground/15" style={{ background: bands(set) }} />{set[0]}</>;

/* The colour sets of Onto Colors. Picking one paints with its main pair; its other pairs show below while the design uses the set. */
export function ColourSets({ value, onChange }) {
  const [picked, setPicked] = useState(null), [bg, colour] = value.map(c => String(c).toUpperCase());
  const set = picked?.includes(bg) && picked.includes(colour) ? picked : setOf(bg, colour);
  const pick = name => { const next = SETS.find(q => q[0] === name); if (!next) return; setPicked(next); onChange(pairsOf(next)[0], next); };
  return (
    <>
      <Select value={set?.[0] ?? null} onValueChange={pick}>
        <SelectTrigger aria-label="Colour sets">{set ? <Name set={set} /> : 'Colour sets'}</SelectTrigger>
        <SelectContent>{SETS.map(q => <SelectItem key={q[0]} value={q[0]}><Name set={q} /></SelectItem>)}</SelectContent>
      </Select>
      {set && <ColourGrid label={`${set[0]} colours`} pairs={pairsOf(set)} value={value} onChange={pair => { setPicked(set); onChange(pair, set); }} />}
    </>
  );
}
