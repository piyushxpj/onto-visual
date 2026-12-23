/* The colour sets of Onto Colors (github.com/piyushxpj/onto-colors, src/colors/settings.js): [name, background, ...colours].
   Shared by the three tools, which each need a background and a colour on top of it. */
export const SETS = [
  ['Lagoon', '#F6F6F6', '#5FE3B4', '#2FD3EE', '#5B8FDC', '#B4F3F4'],
  ['Thermal', '#FFF8F2', '#FF9A5C', '#4FA3FF', '#A9DFF5', '#FFC9D6', '#FFF07A'],
  ['Lime', '#FFFFFF', '#F3F7A8', '#B9EE3A', '#17C21F', '#3FC6FF', '#FFFFFF'],
  ['Rose', '#FFFFFF', '#BBD7FF', '#FFC2E0', '#FF5C9E', '#FF1F80'],
  ['Petal', '#DCE2F3', '#F3E7C9', '#3F6BF2', '#12163F', '#E8143F'],
  ['Onto', '#F3F2EE', '#554FD6', '#FF98D7', '#F17400'],
  ['Ember', '#0A0A0A', '#2A0B06', '#A31D08', '#FF5A1F', '#FFD9A0'],
  ['Violet', '#FFFFFF', '#E6D6FF', '#9C7BFF', '#3B1FB8', '#FF9BD2'],
  ['Oil film', '#0B0D14', '#1B2A6B', '#0FA3B1', '#B8F2C8', '#F7C548', '#E0457B', '#5B2A86'],
  ['Sunset', '#FFF4EA', '#FFD9A8', '#FF9A6B', '#F0527A', '#7A3E9D', '#24305E'],
  ['Deep sea', '#04121F', '#06283D', '#0B5C7A', '#1FB6C1', '#C9FBEF'],
  ['Mint', '#F7FFFB', '#D6F8E6', '#7FE3C0', '#22B8A6', '#0E5F66'],
  ['Peach', '#FFFAF6', '#FFE6D2', '#FFC1A6', '#FF8F87', '#E85D75'],
  ['Citrus', '#FFFDF0', '#FFF3A3', '#FFD53D', '#FF9F1C', '#F2542D'],
  ['Forest', '#F4F6EE', '#DDE8B9', '#8DB255', '#3E7B4F', '#12372A'],
  ['Lavender', '#FBF9FF', '#EDE6FF', '#C9B8FF', '#94A6FF', '#6FD3F2'],
  ['Aurora', '#070B1A', '#10194A', '#3D3BB3', '#19C9A3', '#C7FF7A'],
  ['Berry', '#FFF6FA', '#FFD0E2', '#F2559D', '#A01A7D', '#311847'],
  ['Copper', '#FBF5EF', '#F3D9BF', '#D99A66', '#9C4F2E', '#3B1C16'],
  ['Ice', '#FFFFFF', '#EFF7FF', '#C4E2FF', '#7DB9F5', '#3A6FD8'],
  ['Neon', '#0A0A0A', '#2B00FF', '#C400FF', '#FF2E93', '#FFE600'],
  ['Clay', '#F6F0EA', '#E9C9B5', '#C98B74', '#8A8FA8', '#3F4A63'],
  ['Pearl', '#F2F0F4', '#FFF1E6', '#F6D7EC', '#CFE3FA', '#D8F7E6', '#FFFFFF'],
  ['Mono', '#FFFFFF', '#EDEDED', '#A8A8A8', '#4A4A4A', '#0A0A0A'],
];

const light = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
/* WCAG contrast, 1 to 21 */
export const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((p, q) => q - p); return (hi + .05) / (lo + .05); };
const vivid = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v); };
const best = (list, score) => list.reduce((a, b) => (score(b) > score(a) ? b : a));

/* The set as [background, colour] pairs. First its main pair: the most vivid colour that reads well on its background.
   Then its other colours on that background, then each colour as the background. Pairs too close to see are left out,
   unless the whole set is that pale (Pearl): then every colour is offered on its own background. */
const SEEN = 1.6, READS = 3;
export function pairsOf([, bg, ...rest]) {
  const all = [...new Set(rest)].filter(c => c !== bg), on = b => c => contrast(b, c), clear = all.filter(c => on(bg)(c) >= READS);
  const main = clear.length ? best(clear, vivid) : best(all, on(bg));
  const pairs = [[bg, main], ...all.filter(c => c !== main && on(bg)(c) >= SEEN).map(c => [bg, c])];
  for (const b of [main, ...all.filter(c => c !== main)]) { const c = best([bg, ...all].filter(q => q !== b), on(b)); if (on(b)(c) >= SEEN) pairs.push([b, c]); }
  return pairs.length > 1 ? pairs : [...pairs, ...all.filter(c => c !== main).map(c => [bg, c])];
}
export const setOf = (background, colour) => SETS.find(([, ...q]) => q.includes(background) && q.includes(colour));
/* one clear pair from each set, for Surprise me */
export const MAIN_PAIRS = SETS.map(q => pairsOf(q)[0]).filter(q => contrast(...q) >= 2);

/* Fluid nodes has four colours: the outline takes a second colour of the set, and the text whatever reads best */
export function nodeColours(set, [background, shapeFill], style) {
  const all = [...new Set(set.slice(1))], others = all.filter(c => c !== background && c !== shapeFill), lined = style === 'outline', under = lined ? background : shapeFill;
  const outline = lined || !others.length ? shapeFill : best(others, c => contrast(c, background));
  const own = best([shapeFill, ...all].filter(c => c !== under), c => contrast(c, under));
  const textColor = contrast(own, under) >= 4.5 ? own : best(['#0A0A0A', '#FFFFFF'], c => contrast(c, under));
  return { background, shapeFill, outline, textColor };
}
