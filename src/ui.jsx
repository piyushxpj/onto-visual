import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/* What the three tools share, composed from shadcn/ui. */

/* the canvas area; its height leads on a phone */
export const STAGE = 'stage relative overflow-hidden max-[820px]:order-first max-[820px]:h-[62vh] max-[820px]:border-b';

/* Header, sidebar and stage. `scroll`: the sidebar scrolls as one, instead of only its dials. */
export function Studio({ nav, actions, side, scroll, children }) {
  return (
    <div className="flex h-dvh flex-col max-[820px]:h-auto">
      <header className="flex h-15 shrink-0 items-center gap-2 border-b px-4 max-[820px]:h-auto max-[820px]:flex-wrap max-[820px]:py-2">
        <div className="mr-auto max-[820px]:w-full">{nav}</div>
        {actions}
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-[340px_minmax(0,1fr)] max-[820px]:flex max-[820px]:flex-col">
        <aside className={cn('min-h-0 border-r max-[820px]:border-r-0', scroll ? 'overflow-y-auto' : 'flex flex-col')}>{side}</aside>
        {children}
      </main>
    </div>
  );
}

export const Section = ({ title, className, children }) => (
  <FieldSet className={cn('min-w-0 shrink-0 gap-3 border-b p-4', className)}>
    {title && <FieldLegend variant="label" className="float-left mb-0">{title}</FieldLegend>}
    {children}
  </FieldSet>
);

/* Pick one of a few. `options` is [value, label] pairs; values can be numbers. */
export function Choice({ label, value, onChange, options, columns = options.length, disabled, className }) {
  return (
    <ToggleGroup aria-label={label} variant="outline" spacing={1} disabled={disabled} value={[String(value)]}
      onValueChange={([v]) => { const hit = options.find(o => String(o[0]) === v); if (hit) onChange(hit[0]); }}
      className={cn('grid w-full', className)} style={{ '--gap': 1, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {options.map(([v, t]) => <ToggleGroupItem key={v} value={String(v)} className="px-1">{t}</ToggleGroupItem>)}
    </ToggleGroup>
  );
}

const EASE_OUT = [0.19, 1, 0.22, 1];
/* the label swaps with a short blur when it changes */
export const CopyButton = ({ label, className, ...props }) => (
  <Button className={cn('relative min-w-48 overflow-hidden max-[820px]:min-w-0 max-[820px]:flex-1', className)} {...props}>
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={label} initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -6, filter: 'blur(2px)' }} transition={{ duration: .2, ease: EASE_OUT }}>{label}</motion.span>
    </AnimatePresence>
  </Button>
);

/* `code` null = closed; the last code stays up while the dialog leaves */
export function CodeDialog({ code, copied, onCopy, onClose }) {
  const last = useRef(''); useEffect(() => { if (code != null) last.current = code; }, [code]);
  return (
    <Dialog open={code != null} onOpenChange={open => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>SVG code</DialogTitle>
          <DialogDescription>Copy it and paste it straight into Figma.</DialogDescription>
        </DialogHeader>
        <Textarea readOnly value={code ?? last.current} spellCheck={false} aria-label="SVG code" onFocus={e => e.target.select()} className="field-sizing-fixed h-80 resize-none break-all" />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={onCopy}>{copied ? 'Copied' : 'Copy'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
