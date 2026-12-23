# Onto Studio

Three small generative tools in one app, all exporting clean vector SVG you can paste straight into Figma.

- **Fluid nodes**: blocks joined by smooth, filleted necks into one fluid shape. Use text nodes or shapes only. Patterns: cascade, quote, chain, tree, radial, grid and free. Drag nodes and links, resize any shape, and set each link's route, width, lane or curve.
- **Dot field**: fields of dots joined by liquid necks (Fluid), perforated grids (Grid) or loose tiles (Separate). Patterns: blobs, rings and spirals, bars, text, shapes, scatter, image and hand-painted, with a short set of controls for spacing, links, size and variation.
- **Metaballs**: sixteen patterns of dots and drops joined by fluid necks, with simple dials for fluidity, dot size, amount and links. Nodes cuts any pattern down to just 2, 3, 4, 6 or 8. Dot sizes can be equal or random, each motion has its own speed, and you can draw your own pattern on a grid and repeat it. Switch between Static, for still patterns, and Animate, for six looping motions: Drift, Merge, Gather, Breathe, Connect and Appear. Structured keeps the dots moving along the pattern's own shape, such as round the circle; Unstructured lets them wander. Export as GIF or MP4 (rendered frame by frame in the browser), or as PNG and SVG.

Built with React, Vite, [DialKit](https://www.npmjs.com/package/dialkit), Motion, paper.js, gifenc and Mediabunny, with [shadcn/ui](https://ui.shadcn.com) (nova style, Base UI) on Tailwind CSS for the interface and Inter as its typeface. The components are in `src/components/ui`, and what the three tools share is in `src/ui.jsx`. The DialKit panel keeps its own look, in `src/dials.css`. Colours open the full picker from DialKit 2.3, plus an eyedropper (`src/color-picker.js`), while the panel stays on DialKit 1.4.3.

## Run it

```bash
npm install
npm run dev
```

Open `/#fluid-nodes`, `/#dot-field` or `/#metaballs`, or switch with the tabs in the header.

## Build

```bash
npm run build        # Onto Studio (all tools) → dist/
npm run build:dots   # Dot field on its own → dist-dots/
```

## Credits

Inter is by Rasmus Andersson, under the SIL Open Font License 1.1.

Departure Mono (`src/fonts/`) is by Helena Zhang, under the SIL Open Font License 1.1.
