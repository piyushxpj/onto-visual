import { DialStore } from 'dialkit';
import { mountColorControl } from 'dialkit-picker/vanilla';
import './color-picker.css';

/* DialKit's own colour picker, in place of the browser's, plus an eyedropper.
 * The panel stays on DialKit 1.4.3, whose colour dials open the browser's picker, because later versions restyle the
 * whole panel. So the picker alone comes from DialKit 2.3 (installed as "dialkit-picker").
 * The studio keeps every colour as hex, with two more digits once it has opacity, because that is what Figma, GIF and
 * MP4 can take. Hex, OKLCH and Display P3 are ways to pick and read a colour; one that only a wide-gamut screen can
 * show settles on its nearest hex. */
const WIDTH = 280, GAP = 8, MARGIN = 8, KEY = 'studio-colour-format', FORMATS = ['hex', 'oklch', 'p3'];
const formatOf = css => (/^\s*oklch\(/i.test(css) ? 'oklch' : /^\s*color\(display-p3/i.test(css) ? 'p3' : 'hex');
let format = 'hex', current = null;
try { const f = localStorage.getItem(KEY); if (FORMATS.includes(f)) format = f; } catch { /* storage blocked */ }

const pixel = colorSpace => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { colorSpace, willReadFrequently: true });
  return css => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
};
const srgb = pixel('srgb'), p3 = pixel('display-p3');
const solid = css => (css[0] === '#' ? css.length === 9 ? css.slice(0, 7) : css.length === 5 ? css.slice(0, 4) : css
  : css.replace(/\s*\/[^)]*\)$/, ')').replace(/^(rgb|hsl)a?\(([^,]+,[^,]+,[^,]+),[^)]*\)$/i, '$1($2)'));
const toHex = css => {
  css = css.trim(); const a = srgb(css)[3];
  return '#' + [...srgb(solid(css)).slice(0, 3), ...(a < 255 ? [a] : [])].map(n => n.toString(16).padStart(2, '0')).join('');
};
const near = (a, b, by) => a.every((n, i) => Math.abs(n - b[i]) <= by);
const sameHex = (a, b) => near(srgb(solid(a)), srgb(solid(b)), 1) && Math.abs(srgb(a)[3] - srgb(b)[3]) <= 1;
const outOfHex = css => !near(p3(solid(css)), p3(solid(toHex(css))), 2);

const DROPPER = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 9-8.414 8.414A2 2 0 0 0 3 18.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 3.828 21h1.344a2 2 0 0 0 1.414-.586L15 12"/><path d="m18 9 .4.4a1 1 0 1 1-3 3l-3.8-3.8a1 1 0 1 1 3-3l.4.4 3.4-3.4a1 1 0 1 1 3 3z"/><path d="m2 22 .414-.414"/></svg>';

/* `anchor` is what was clicked, `get` and `set` read and write its colour; `side` opens it beside the panel */
export function toggleColorPicker(anchor, { label, get, set, side, focus = anchor }) {
  const again = current?.anchor === anchor;
  current?.close();
  if (again) return;

  const box = document.createElement('div'), root = document.createElement('div');
  box.className = 'dials color-picker'; root.className = 'dialkit-root'; root.dataset.theme = 'light';
  box.append(root); document.body.append(box);

  let last = toHex(get()), picked = last, muted = false, frame = 0;
  const props = value => ({ label, value, onChange });
  const picker = mountColorControl(root, props(last), 'inline');
  const tabs = root.querySelectorAll('.dialkit-color-format');
  /* put a hex into the picker without leaving the chosen format */
  const show = hex => { muted = true; picker.update(props(hex)); if (format !== 'hex') tabs[FORMATS.indexOf(format)].click(); muted = false; };
  const apply = hex => { last = hex; set(hex); };
  function onChange(css) {
    if (muted) return;
    picked = css;
    const f = formatOf(css), hex = toHex(css), switched = f !== format;
    if (switched) { format = f; try { localStorage.setItem(KEY, f); } catch { /* storage blocked */ } }
    if (!switched || !sameHex(hex, last)) apply(hex);
  }
  const settle = () => { if (picked && outOfHex(picked)) show(last); picked = ''; };
  show(last);

  if (window.EyeDropper) {
    const formats = root.querySelector('.dialkit-color-format-row'), row = document.createElement('div'), b = document.createElement('button');
    row.className = 'color-picker-top'; formats.before(row); row.append(formats, b);
    b.type = 'button'; b.className = 'color-picker-dropper'; b.title = 'Pick a color from the screen'; b.setAttribute('aria-label', b.title); b.innerHTML = DROPPER;
    b.addEventListener('click', async () => {
      try { const { sRGBHex } = await new window.EyeDropper().open(); if (!box.isConnected) return; apply(toHex(sRGBHex) + last.slice(7)); show(last); }
      catch (e) { if (e.name !== 'AbortError') { b.disabled = true; b.title = 'The eyedropper isn’t available in this window'; } }
    });
  }

  /* beside the panel for a dial, above or below for the toolbar; whatever fits */
  const place = () => {
    const a = anchor.getBoundingClientRect(), h = box.offsetHeight, vw = innerWidth, vh = innerHeight;
    const edge = side && side.getBoundingClientRect().right + GAP, beside = side && edge + WIDTH + MARGIN <= vw;
    const below = a.bottom + GAP, above = a.top - GAP - h;
    const left = beside ? edge : a.left, top = beside ? a.top - 32 : below + h + MARGIN <= vh ? below : above;
    box.style.left = Math.max(MARGIN, Math.min(left, vw - WIDTH - MARGIN)) + 'px';
    box.style.top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN)) + 'px';
  };
  /* follow the row while it scrolls, take in changes made elsewhere, and go when the row goes */
  const tick = () => {
    if (!anchor.isConnected || !anchor.getClientRects().length) return close();
    const now = get(); if (now.toLowerCase() !== last) { const hex = toHex(now); if (hex !== last) show(last = hex); }
    place(); frame = requestAnimationFrame(tick);
  };
  const outside = e => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = e => {
    const stops = [...box.querySelectorAll('[tabindex="0"], input, .color-picker-dropper')].filter(n => n.getClientRects().length && !n.disabled);
    const leaving = e.key === 'Tab' && document.activeElement === (e.shiftKey ? stops[0] : stops.at(-1));
    if (e.key === 'Escape' || leaving) { e.preventDefault(); close(true); }
    e.stopPropagation(); // the tools' own shortcuts
  };
  function close(refocus) {
    cancelAnimationFrame(frame); picker.destroy(); box.remove(); current = null;
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('focusin', outside);
    if (refocus) focus?.focus({ preventScroll: true });
  }

  box.addEventListener('keydown', onKey); box.addEventListener('keyup', settle); box.addEventListener('pointerup', settle); box.addEventListener('change', settle);
  current = { anchor, close };
  tick();
  root.querySelector('.dialkit-color-format[tabindex="0"]').focus({ preventScroll: true });
  document.addEventListener('pointerdown', outside, true); document.addEventListener('focusin', outside);
}

/* The panel's colour dials: DialKit 1.4.3 opens the browser's picker by clicking a hidden colour input, so that click is
   caught here. Only the open tool's panels are registered, and no tool has two colour dials with the same name. */
const colourDial = label => {
  for (const panel of DialStore.getPanels()) {
    const find = list => { for (const c of list) { if (c.type === 'color' && c.label === label) return c; const q = c.children && find(c.children); if (q) return q; } };
    const c = find(panel.controls); if (c) return [panel.id, c.path];
  }
};
document.addEventListener('click', e => {
  if (!e.target.matches?.('.dialkit-color-picker-native')) return;
  const row = e.target.closest('.dialkit-color-control'), label = row.querySelector('.dialkit-color-label').textContent, at = colourDial(label);
  if (!at) return; // the browser's picker still works
  e.preventDefault();
  toggleColorPicker(row, { label, get: () => DialStore.getValue(...at), set: v => DialStore.updateValue(...at, v), side: row.closest('.dials'), focus: row.querySelector('.dialkit-color-swatch') });
}, true);
