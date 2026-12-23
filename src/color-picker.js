import { mountColorControl } from 'dialkit-picker/vanilla';
import './color-picker.css';

/* DialKit's own colour picker, in place of the browser's.
 * The panel stays on DialKit 1.4.3, whose colour dials open the browser's picker, because later versions restyle the
 * whole panel. So the picker alone comes from DialKit 3 (installed as "dialkit-picker"), and it opens for every
 * <input type="color"> in the studio: the dials' and the ones in the canvas toolbar. Values go back through the input. */
const WIDTH = 280, GAP = 8, MARGIN = 8;
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
let current = null;

/* the studio's colours are six-digit hex; a typed name, rgb() or oklch() is turned into one, without its opacity */
const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
function toHex(css) {
  if (/^#[0-9a-f]{6}/i.test(css)) return css.slice(0, 7).toLowerCase();
  ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1);
  return '#' + [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join('');
}

function open(input) {
  const row = input.closest('.dialkit-color-control'), anchor = row || input;
  const label = row?.querySelector('.dialkit-color-label')?.textContent || input.getAttribute('aria-label') || 'Colour';
  const box = document.createElement('div'), root = document.createElement('div');
  box.className = 'dials color-picker'; root.className = 'dialkit-root'; root.dataset.theme = 'light';
  box.append(root); document.body.append(box);

  let last = input.value, frame = 0;
  const props = value => ({ label, value, allowGradient: false, onChange });
  const picker = mountColorControl(root, props(last), 'inline');
  function onChange(css) {
    last = toHex(css);
    setValue.call(input, last); input.dispatchEvent(new Event('input', { bubbles: true }));
    if (css.toLowerCase() !== last) picker.update(props(last));
  }

  /* beside the panel for a dial, above or below for the toolbar; whatever fits */
  const place = () => {
    const a = anchor.getBoundingClientRect(), h = box.offsetHeight, vw = innerWidth, vh = innerHeight;
    const side = row && a.right + GAP + WIDTH + MARGIN <= vw;
    const below = a.bottom + GAP, above = a.top - GAP - h;
    const left = side ? (row.closest('.dials')?.getBoundingClientRect().right ?? a.right) + GAP : a.left;
    const top = side ? a.top - 32 : below + h + MARGIN <= vh ? below : above;
    box.style.left = Math.max(MARGIN, Math.min(left, vw - WIDTH - MARGIN)) + 'px';
    box.style.top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN)) + 'px';
  };
  /* follow the row while it scrolls, take in changes made elsewhere, and go when the row goes */
  const tick = () => {
    if (!input.isConnected || !anchor.getClientRects().length) return close();
    if (input.value !== last) picker.update(props(last = input.value));
    place(); frame = requestAnimationFrame(tick);
  };
  const outside = e => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  const onKey = e => {
    const stops = [...box.querySelectorAll('[tabindex="0"], input')].filter(n => n.getClientRects().length);
    const leaving = e.key === 'Tab' && document.activeElement === (e.shiftKey ? stops[0] : stops.at(-1));
    if (e.key === 'Escape' || leaving) { e.preventDefault(); close(true); }
    e.stopPropagation(); // the tools' own shortcuts
  };
  function close(refocus) {
    cancelAnimationFrame(frame); picker.destroy(); box.remove(); current = null;
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('focusin', outside);
    if (refocus) (row?.querySelector('.dialkit-color-swatch') || input).focus({ preventScroll: true });
  }

  box.addEventListener('keydown', onKey);
  tick();
  box.querySelector('.dialkit-color-plane').focus({ preventScroll: true });
  document.addEventListener('pointerdown', outside, true); document.addEventListener('focusin', outside);
  current = { input, close };
}

document.addEventListener('click', e => {
  const input = e.target;
  if (!(input instanceof HTMLInputElement) || input.type !== 'color') return;
  e.preventDefault(); // keeps the browser's picker shut
  const again = current?.input === input;
  current?.close();
  if (!again) open(input);
}, true);
