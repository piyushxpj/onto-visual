import { draw } from './engine';

/* Render the loop frame by frame (never screen-recorded, so nothing is dropped) into a GIF or MP4. */
export const GIF_FPS = 25, MP4_FPS = 60;
const breath = () => new Promise(r => setTimeout(r, 0));
const even = v => Math.round(v / 2) * 2;
function stage(g, width, opts) {
  const c = document.createElement('canvas'); c.width = even(width); c.height = even((width * g.H) / g.W);
  return [c, c.getContext('2d', opts)];
}
/* GIF and MP4 have no see-through colours, so a background with opacity is laid over white */
const over = (ctx, ...cols) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ['#fff', ...cols].forEach(q => { ctx.fillStyle = q; ctx.fillRect(0, 0, 1, 1); }); return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
const flat = (ctx, d) => ({ ...d, background: `rgb(${over(ctx, d.background).join()})` });
const stopIf = signal => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };

export async function toGIF(g, d, { width, onProgress, signal }) {
  const { GIFEncoder } = await import('gifenc');
  const [c, ctx] = stage(g, width, { willReadFrequently: true }), N = Math.max(2, Math.round(d.loop * GIF_FPS)), gif = GIFEncoder({ initialCapacity: 1 << 20 });
  /* two flat colours: 32 exact blends between them give clean edges with no dithering */
  d = flat(ctx, d);
  const a = over(ctx, d.background), b = over(ctx, d.background, d.color), n = 32, palette = Array.from({ length: n }, (_, i) => a.map((v, k) => Math.round(v + ((b[k] - v) * i) / (n - 1))));
  const ch = [0, 1, 2].reduce((m, k) => (Math.abs(b[k] - a[k]) > Math.abs(b[m] - a[m]) ? k : m), 0), span = b[ch] - a[ch];
  const lut = Uint8Array.from({ length: 256 }, (_, v) => (span ? Math.min(n - 1, Math.max(0, Math.round(((v - a[ch]) / span) * (n - 1)))) : 0));
  const idx = new Uint8Array(c.width * c.height);
  for (let i = 0; i < N; i++) {
    stopIf(signal); draw(ctx, c.width, g, d, i / N);
    const px = ctx.getImageData(0, 0, c.width, c.height).data; for (let k = 0, q = ch; k < idx.length; k++, q += 4) idx[k] = lut[px[q]];
    gif.writeFrame(idx, c.width, c.height, { palette: i ? undefined : palette, delay: 1000 / GIF_FPS, repeat: 0 });
    onProgress((i + 1) / N); await breath();
  }
  gif.finish(); return new Blob([gif.bytes()], { type: 'image/gif' });
}

export async function toMP4(g, d, { width, loops, onProgress, signal }) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, canEncodeVideo, QUALITY_VERY_HIGH } = await import('mediabunny');
  const [c, ctx] = stage(g, width), N = Math.max(2, Math.round(d.loop * MP4_FPS)), total = N * loops;
  if (typeof VideoEncoder === 'undefined' || !(await canEncodeVideo('avc', { width: c.width, height: c.height, quality: QUALITY_VERY_HIGH }))) throw new Error('This browser can’t make MP4 files. Try Chrome or Safari, or save a GIF instead.');
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), src = new CanvasSource(c, { codec: 'avc', quality: QUALITY_VERY_HIGH });
  d = flat(ctx, d);
  out.addVideoTrack(src, { frameRate: MP4_FPS });
  try {
    await out.start();
    for (let i = 0; i < total; i++) { stopIf(signal); draw(ctx, c.width, g, d, (i % N) / N); await src.add(i / MP4_FPS, 1 / MP4_FPS); onProgress((i + 1) / total); if (i % 4 === 0) await breath(); }
    await out.finalize();
  } catch (e) { try { await out.cancel(); } catch { /* already closed */ } throw e; }
  return new Blob([out.target.buffer], { type: 'video/mp4' });
}

export async function toPNG(g, d, u, { width }) {
  const [c, ctx] = stage(g, width); draw(ctx, c.width, g, d, u);
  return new Promise(r => c.toBlob(r, 'image/png'));
}

/* On claude.ai downloads go through the page's own capability; elsewhere a normal download link works. */
export async function saveFile(blob, filename) {
  if (window.claude?.use) {
    const dl = await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 8000))]);
    if (!dl) throw new Error('Saving isn’t available in this view. Open the page on claude.ai while signed in.');
    await dl.save({ filename, data: blob }); return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
