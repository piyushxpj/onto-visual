# Shape Studio

Two small generative tools in one app, both exporting clean vector SVG you can paste straight into Figma.

- **Fluid nodes**: blocks joined by smooth, filleted necks into one fluid shape. Use text nodes or shapes only. Patterns: cascade, quote, chain, tree, radial, grid and free. Drag nodes and links, resize any shape, and set each link's route, width, lane or curve.
- **Dot field**: fields of dots joined by liquid necks (Fluid), perforated grids (Grid) or loose tiles (Separate). Patterns: blobs, rings and spirals, bars, text, shapes, scatter, image and hand-painted, with a short set of controls for spacing, links, size and variation.

Built with React, Vite, [DialKit](https://www.npmjs.com/package/dialkit), Motion and paper.js, styled with the Agentic design system.

## Run it

```bash
npm install
npm run dev
```

Open `/#fluid-nodes` or `/#dot-field`, or switch with the tabs in the header.

## Build

```bash
npm run build        # Shape Studio (both tools) → dist/
npm run build:dots   # Dot field on its own → dist-dots/
```

## Credits

Departure Mono (`src/fonts/`) is by Helena Zhang, under the SIL Open Font License 1.1.
