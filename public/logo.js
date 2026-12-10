// Pick a Pic brand marks. One source of truth for the SVG files, the in-app
// logos and the logo drawn onto photo frames (canvas).

export const YELLOW = '#FFD400';
export const BLACK = '#0B0B0B';
export const WHITE = '#FFFFFF';

// Wordmark: geometric monoline lowercase "pick a pic", drawn as strokes so it
// renders identically everywhere (no font dependency).
export const WORD_VB = [-8, -18, 608, 136];
const STROKE = 14;
export const WORD_STROKES = [
  // p
  'M7 20V105', 'M37 20a30 30 0 1 1 0 60a30 30 0 1 1 0-60',
  // i
  'M97 20V80',
  // c
  'M178.21 28.79A30 30 0 1 0 178.21 71.21',
  // k
  'M208 0V80', 'M240 22L210 52', 'M222 42L244 80',
  // a
  'M330 20a30 30 0 1 1 0 60a30 30 0 1 1 0-60', 'M360 20V80',
  // p
  'M414 20V105', 'M444 20a30 30 0 1 1 0 60a30 30 0 1 1 0-60',
  // i
  'M504 20V80',
  // c
  'M585.21 28.79A30 30 0 1 0 585.21 71.21',
];
// The dots of the two "i"s are little tilted squares: the "picked" picture.
export const WORD_DOTS = [[97, -4], [504, -4]];
const DOT = 19;
const DOT_ROT = 12;

export function wordmarkSVG(color = WHITE, dot = YELLOW) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${WORD_VB.join(' ')}" role="img" aria-label="pick a pic">` +
    `<g fill="none" stroke="${color}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">` +
    WORD_STROKES.map((d) => `<path d="${d}"/>`).join('') + '</g>' +
    WORD_DOTS.map(([x, y]) => `<rect x="${x - DOT / 2}" y="${y - DOT / 2}" width="${DOT}" height="${DOT}" rx="2" fill="${dot}" transform="rotate(${DOT_ROT} ${x} ${y})"/>`).join('') +
    '</svg>';
}

// Icon: a 2x2 photo grid where one square has been "picked" (yellow, tilted,
// with a lens ring).
export function iconSVG({ bg = BLACK, tile = WHITE, rounded = true } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Pick a Pic">` +
    `<rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${bg}"/>` +
    `<g fill="${tile}"><rect x="92" y="92" width="150" height="150" rx="26"/><rect x="92" y="270" width="150" height="150" rx="26"/><rect x="270" y="270" width="150" height="150" rx="26"/></g>` +
    `<g transform="rotate(9 345 167)"><rect x="266" y="88" width="158" height="158" rx="28" fill="${YELLOW}"/>` +
    `<circle cx="345" cy="167" r="36" fill="none" stroke="${BLACK}" stroke-width="14"/></g>` +
    '</svg>';
}

// Horizontal lockup: icon + wordmark. theme 'light' = for white backgrounds.
export function lockupSVG(theme = 'light') {
  const dark = theme === 'dark';
  const icon = iconSVG({ bg: dark ? '#1E1E1E' : BLACK }).replace('<svg ', '<svg x="0" y="0" width="136" height="136" ');
  const word = wordmarkSVG(dark ? WHITE : BLACK).replace('<svg ', '<svg x="164" y="18" width="447" height="100" ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 611 136" role="img" aria-label="Pick a Pic">${icon}${word}</svg>`;
}

// ---- Canvas versions (browser only) ----
let paths = null;
function wordPaths() {
  if (!paths) paths = WORD_STROKES.map((d) => new Path2D(d));
  return paths;
}

/** Draws the wordmark centred on cx, with its top edge at `top`, `h` px tall. */
export function drawWordmark(ctx, cx, top, h, color = WHITE, dot = YELLOW) {
  const [vx, vy, vw, vh] = WORD_VB;
  const s = h / vh;
  const w = vw * s;
  ctx.save();
  ctx.translate(cx - w / 2 - vx * s, top - vy * s);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.lineWidth = STROKE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const p of wordPaths()) ctx.stroke(p);
  ctx.fillStyle = dot;
  for (const [x, y] of WORD_DOTS) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((DOT_ROT * Math.PI) / 180);
    ctx.fillRect(-DOT / 2, -DOT / 2, DOT, DOT);
    ctx.restore();
  }
  ctx.restore();
}
