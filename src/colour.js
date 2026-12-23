/* Colours are #rrggbb, or #rrggbbaa once they have opacity. SVG gets the opacity as its own attribute,
   because design tools don't all read eight-digit hex. */
export const svgPaint = (attr, hex) => /^#[0-9a-f]{8}$/i.test(hex) ? `${attr}="${hex.slice(0, 7)}" ${attr}-opacity="${+(parseInt(hex.slice(7), 16) / 255).toFixed(3)}"` : `${attr}="${hex}"`;
