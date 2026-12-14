// The 15 frame templates. Every frame is drawn on a 1200 x 1600 canvas (3:4).
// A frame defines: background, the photo area, how a photo slot looks, and
// where the event's custom text goes.

import { drawWordmark, YELLOW as Y, BLACK as K, WHITE as WH } from './logo.js';

export const CW = 1200;
export const CH = 1600;

const SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
const SERIF = 'Didot, "Bodoni 72", "Times New Roman", Georgia, serif';
const HAND = '"Marker Felt", Noteworthy, "Chalkboard SE", "Comic Sans MS", cursive';
const MONO = '"Courier New", Courier, monospace';

// ---------- helpers ----------
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (!r) { ctx.rect(x, y, w, h); return; }
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawCover(ctx, img, x, y, w, h, r = 0) {
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  if (!img) {
    ctx.fillStyle = '#2a2a2a';
    ctx.fillRect(x, y, w, h);
  } else {
    const iw = img.width, ih = img.height;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
  }
  ctx.restore();
}

function gridSlots(a) {
  const sw = (a.w - a.gap) / 2;
  const sh = (a.h - a.gap) / 2;
  return [
    { x: a.x, y: a.y, w: sw, h: sh },
    { x: a.x + sw + a.gap, y: a.y, w: sw, h: sh },
    { x: a.x, y: a.y + sh + a.gap, w: sw, h: sh },
    { x: a.x + sw + a.gap, y: a.y + sh + a.gap, w: sw, h: sh },
  ];
}

function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function spacedWidth(ctx, text, sp) {
  if (!sp) return ctx.measureText(text).width;
  let w = 0;
  for (const ch of text) w += ctx.measureText(ch).width + sp;
  return w - sp;
}

function drawSpaced(ctx, text, cx, y, sp) {
  if (!sp) {
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, y);
    return;
  }
  let x = cx - spacedWidth(ctx, text, sp) / 2;
  ctx.textAlign = 'left';
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + sp;
  }
}

function fitSize(ctx, text, font, size, maxW, spEm = 0) {
  while (size > 16) {
    ctx.font = font(size);
    if (spacedWidth(ctx, text, spEm * size) <= maxW) break;
    size -= 2;
  }
  return size;
}

/**
 * Centres the event title, the guest's message (if any), the subtitle and the
 * (optional) logo vertically between o.top and o.bottom. Shrinks everything a
 * little when it doesn't fit.
 */
function textBlock(ctx, ev, o) {
  const avail = o.bottom - o.top;
  for (let scale = 1; ; scale -= 0.08) {
    const last = scale < 0.6;
    const items = [];
    const add = (raw, upper, font, size, color, spEm) => {
      const text = (upper ? (raw || '').toUpperCase() : (raw || '')).trim();
      if (!text || !font) return;
      const s = fitSize(ctx, text, font, Math.round(size * scale), o.maxW ?? 1040, spEm || 0);
      ctx.font = font(s);
      const m = ctx.measureText(text);
      items.push({
        text, font: font(s), color, sp: (spEm || 0) * s,
        asc: m.actualBoundingBoxAscent || s * 0.75,
        desc: m.actualBoundingBoxDescent || s * 0.2,
      });
    };
    add(ev.title, o.titleUpper, o.titleFont, o.titleSize, o.titleColor, o.titleSp);
    add(ev.note, false, o.noteFont || o.titleFont || o.subFont,
      o.noteSize || Math.round((o.subSize || 30) * 1.3), o.noteColor || o.titleColor || o.subColor, 0);
    add(ev.subtitle, o.subUpper, o.subFont, o.subSize, o.subColor, o.subSp);
    if (ev.showLogo && o.logo) items.push({ logo: true, h: Math.round((o.logoH || 30) * scale) });
    if (!items.length) return;

    const gap = (o.gap ?? 18) * scale;
    const heights = items.map((it) => (it.logo ? it.h : it.asc + it.desc));
    const total = heights.reduce((a2, b2) => a2 + b2, 0) + gap * (items.length - 1);
    if (total > avail && !last) continue;
    let y = o.top + Math.max(0, (avail - total) / 2);
    const cx = o.cx ?? CW / 2;
    ctx.textBaseline = 'alphabetic';
    items.forEach((it, i) => {
      if (it.logo) {
        drawWordmark(ctx, cx, y, it.h, o.logo, o.logoDot || Y);
      } else {
        ctx.font = it.font;
        ctx.fillStyle = it.color;
        if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 24; }
        drawSpaced(ctx, it.text, cx, y + it.asc, it.sp);
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'transparent';
      }
      y += heights[i] + gap;
    });
    return;
  }
}

/** Text written along a line at an angle (used by the film frames). */
function rotatedText(ctx, text, cx, cy, angle, font, size, color, maxLen, sp = 0) {
  if (!text) return;
  const s = fitSize(ctx, text, font, size, maxLen, sp);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.font = font(s);
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  drawSpaced(ctx, text, 0, 0, sp * s);
  ctx.restore();
}

function asterisk(ctx, x, y, r, color, lw = 3) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4 + 0.15;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
    ctx.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 1.05);
    ctx.stroke();
  }
  ctx.restore();
}

function dateStamp() {
  const d = new Date();
  return `'${String(d.getFullYear()).slice(2)} ${d.getMonth() + 1} ${d.getDate()}`;
}

function triangle(ctx, x, y, size, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size / 2);
  ctx.lineTo(x + size * 1.4, y);
  ctx.lineTo(x, y + size / 2);
  ctx.closePath();
  ctx.fill();
}

/** A torn piece of paper (cut-out label). */
function paperLabel(ctx, cx, cy, w, h, angle, seed) {
  const rnd = seeded(seed);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  const pts = [];
  const step = 18;
  for (let x = -w / 2; x < w / 2; x += step) pts.push([x, -h / 2 + (rnd() - 0.5) * 8]);
  for (let y = -h / 2; y < h / 2; y += step) pts.push([w / 2 + (rnd() - 0.5) * 8, y]);
  for (let x = w / 2; x > -w / 2; x -= step) pts.push([x, h / 2 + (rnd() - 0.5) * 8]);
  for (let y = h / 2; y > -h / 2; y -= step) pts.push([-w / 2 + (rnd() - 0.5) * 8, y]);
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#FBFBF8';
  ctx.fill();
  ctx.restore();
}

// ---------- frame colors ----------
// Every frame has one main color (frame.color) that people can swap. Text
// and details on top of it switch between dark and light automatically.
function rgbOf(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex) {
  const [r, g, b] = rgbOf(hex).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const isLight = (hex) => luminance(hex) > 0.36;
/** Black or white, whichever reads better on this color. */
const inkOn = (hex) => (isLight(hex) ? K : WH);
/** Softer text (subtitles) on this color. */
const softOn = (hex) => (isLight(hex) ? 'rgba(11,11,11,0.66)' : 'rgba(255,255,255,0.86)');
/** The accent itself when it shows on black; white if it's too dark to see. */
const glowOn = (hex) => (luminance(hex) < 0.06 ? WH : hex);
/** Small accent text: yellow on black (the original look), else a soft ink. */
const subOn = (hex) => (luminance(hex) < 0.06 ? dotOn(hex) : softOn(hex));
/** Yellow logo dots, or white ones when the color is close to yellow. */
function dotOn(hex) {
  const [r, g, b] = rgbOf(hex), [yr, yg, yb] = rgbOf(Y);
  return Math.hypot(r - yr, g - yg, b - yb) < 110 ? WH : Y;
}
function withAlpha(hex, a) {
  const [r, g, b] = rgbOf(hex);
  return `rgba(${r},${g},${b},${a})`;
}

const sans = (w) => (s) => `${w} ${s}px ${SANS}`;
const plainSlot = (r = 0) => (ctx, img, s) => drawCover(ctx, img, s.x, s.y, s.w, s.h, r);

// ---------- the 10 frames ----------
export const FRAMES = [
  {
    id: 'noir',
    name: 'Classic Noir',
    color: K,
    area: { x: 60, y: 60, w: 1080, h: 1344, gap: 24 },
    bg(ctx, ev) { ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH); },
    slot: plainSlot(0),
    text(ctx, ev) {
      const C = ev.color;
      textBlock(ctx, ev, {
        top: 1404, bottom: 1585,
        titleFont: sans('bold'), titleSize: 78, titleColor: inkOn(C),
        subFont: sans(600), subSize: 28, subColor: subOn(C), subUpper: true, subSp: 0.28,
        logo: inkOn(C), logoDot: dotOn(C),
      });
    },
  },
  {
    id: 'gallery',
    name: 'Gallery White',
    color: WH,
    area: { x: 70, y: 70, w: 1060, h: 1320, gap: 20 },
    bg(ctx, ev) {
      ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = inkOn(ev.color); ctx.lineWidth = 2; ctx.strokeRect(30, 30, CW - 60, CH - 60);
    },
    slot: plainSlot(0),
    text(ctx, ev) {
      const C = ev.color;
      textBlock(ctx, ev, {
        top: 1390, bottom: 1570,
        titleFont: sans(300), titleSize: 80, titleColor: inkOn(C), titleSp: 0.02,
        subFont: sans(600), subSize: 26, subColor: softOn(C), subUpper: true, subSp: 0.35,
        logo: inkOn(C), logoDot: dotOn(C),
      });
    },
  },
  {
    id: 'pop',
    name: 'Yellow Pop',
    color: Y,
    area: { x: 56, y: 56, w: 1074, h: 1336, gap: 40 },
    bg(ctx, ev) { ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH); },
    slot(ctx, img, s) {
      ctx.fillStyle = K;
      ctx.fillRect(s.x + 14, s.y + 14, s.w, s.h);
      drawCover(ctx, img, s.x, s.y, s.w, s.h);
      ctx.strokeStyle = K; ctx.lineWidth = 8;
      ctx.strokeRect(s.x + 4, s.y + 4, s.w - 8, s.h - 8);
    },
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1410, bottom: 1585,
        titleFont: (s) => `italic 900 ${s}px ${SANS}`, titleSize: 90, titleColor: inkOn(ev.color), titleUpper: true,
        subFont: sans('bold'), subSize: 28, subColor: inkOn(ev.color), subUpper: true, subSp: 0.3,
        logo: inkOn(ev.color), logoDot: dotOn(ev.color),
      });
    },
  },
  {
    id: 'film',
    name: 'Film Strip',
    color: K,
    area: { x: 90, y: 80, w: 1020, h: 1262, gap: 22 },
    bg(ctx, ev) {
      const C = ev.color;
      ctx.fillStyle = C; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = isLight(C) ? K : '#EDEDED';
      for (let y = 26; y < CH - 40; y += 64) {
        roundRect(ctx, 22, y, 36, 42, 7); ctx.fill();
        roundRect(ctx, CW - 58, y, 36, 42, 7); ctx.fill();
      }
      ctx.fillStyle = subOn(C);
      ctx.font = `bold 20px ${MONO}`;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      ctx.fillText('◂ 01A', 92, 56);
      ctx.textAlign = 'center';
      ctx.fillText('PICK·A·PIC 400', CW / 2, 56);
      ctx.textAlign = 'right';
      ctx.fillText('02A ▸', CW - 92, 56);
    },
    slot: plainSlot(0),
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1342, bottom: 1580, maxW: 1000,
        titleFont: sans('bold'), titleSize: 72, titleColor: inkOn(ev.color),
        subFont: (s) => `bold ${s}px ${MONO}`, subSize: 30, subColor: subOn(ev.color), subUpper: true, subSp: 0.12,
        logo: inkOn(ev.color), logoDot: dotOn(ev.color),
      });
    },
  },
  {
    id: 'polaroid',
    name: 'Instant Snaps',
    color: '#F4F4F1',
    area: { x: 80, y: 60, w: 1040, h: 1380, gap: 44 },
    bg(ctx, ev) { ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH); },
    slot(ctx, img, s, i) {
      const angle = [-2.2, 1.8, 1.5, -1.6][i] ?? -1.2;
      const pad = s.w * 0.045, bottom = s.w * 0.16;
      ctx.save();
      ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.translate(-s.w / 2, -s.h / 2);
      ctx.shadowColor = 'rgba(0,0,0,0.22)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
      ctx.fillStyle = WH; ctx.fillRect(0, 0, s.w, s.h);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      drawCover(ctx, img, pad, pad, s.w - pad * 2, s.h - pad - bottom);
      // tape
      ctx.translate(s.w / 2, 0);
      ctx.rotate(-0.07);
      ctx.fillStyle = 'rgba(255,212,0,0.85)';
      ctx.fillRect(-s.w * 0.15, -20, s.w * 0.3, 42);
      ctx.restore();
    },
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1444, bottom: 1590, gap: 12,
        titleFont: (s) => `${s}px ${HAND}`, titleSize: 72, titleColor: inkOn(ev.color),
        subFont: (s) => `${s}px ${HAND}`, subSize: 34, subColor: softOn(ev.color),
        logo: inkOn(ev.color), logoDot: dotOn(ev.color), logoH: 26,
      });
    },
  },
  {
    id: 'hazard',
    name: 'Bold Stripes',
    color: Y,
    area: { x: 84, y: 84, w: 1032, h: 1288, gap: 20 },
    bg(ctx, ev) {
      ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH);
      ctx.save();
      ctx.fillStyle = luminance(ev.color) < 0.03 ? WH : K;
      ctx.translate(CW / 2, CH / 2);
      ctx.rotate(-Math.PI / 4);
      for (let x = -1500; x < 1500; x += 90) ctx.fillRect(x, -1500, 45, 3000);
      ctx.restore();
      ctx.fillStyle = WH;
      roundRect(ctx, 44, 44, CW - 88, CH - 88, 28); ctx.fill();
    },
    slot: plainSlot(12),
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1372, bottom: 1540, maxW: 1000,
        titleFont: sans(900), titleSize: 84, titleColor: K, titleUpper: true,
        subFont: sans('bold'), subSize: 28, subColor: K, subUpper: true, subSp: 0.3,
        logo: K,
      });
    },
  },
  {
    id: 'halftone',
    name: 'Halftone',
    color: Y,
    area: { x: 64, y: 64, w: 1072, h: 1340, gap: 28 },
    bg(ctx, ev) {
      ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = inkOn(ev.color);
      const corners = [[CW, 0], [0, CH]];
      for (let y = 0; y <= CH; y += 26) {
        for (let x = 0; x <= CW; x += 26) {
          let r = 0;
          for (const [cx, cy] of corners) {
            const d = Math.hypot(x - cx, y - cy);
            r = Math.max(r, 11 * (1 - d / 440));
          }
          if (r > 0.6) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
        }
      }
    },
    slot(ctx, img, s) {
      ctx.fillStyle = WH; ctx.fillRect(s.x, s.y, s.w, s.h);
      drawCover(ctx, img, s.x + 10, s.y + 10, s.w - 20, s.h - 20);
    },
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1404, bottom: 1590,
        titleFont: sans(900), titleSize: 84, titleColor: inkOn(ev.color),
        subFont: sans('bold'), subSize: 28, subColor: inkOn(ev.color), subUpper: true, subSp: 0.3,
        logo: inkOn(ev.color), logoDot: dotOn(ev.color),
      });
    },
  },
  {
    id: 'marquee',
    name: 'Marquee Lights',
    color: Y,
    area: { x: 110, y: 110, w: 980, h: 1220, gap: 20 },
    bg(ctx, ev) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = glowOn(ev.color); roundRect(ctx, 22, 22, CW - 44, CH - 44, 44); ctx.fill();
      ctx.fillStyle = K; roundRect(ctx, 82, 82, CW - 164, CH - 164, 20); ctx.fill();
      // bulbs along the band
      const inset = 52, step = 66;
      const pts = [];
      for (let x = inset; x <= CW - inset; x += (CW - 2 * inset) / Math.round((CW - 2 * inset) / step)) { pts.push([x, inset], [x, CH - inset]); }
      for (let y = inset + step; y < CH - inset - step / 2; y += (CH - 2 * inset) / Math.round((CH - 2 * inset) / step)) { pts.push([inset, y], [CW - inset, y]); }
      ctx.fillStyle = '#FFF7D1'; ctx.shadowColor = '#FFFFFF'; ctx.shadowBlur = 16;
      for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fill(); }
      ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';
    },
    slot: plainSlot(8),
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1336, bottom: 1512, maxW: 960,
        titleFont: sans(900), titleSize: 80, titleColor: glowOn(ev.color), titleUpper: true, glow: withAlpha(glowOn(ev.color), 0.6),
        subFont: sans('bold'), subSize: 28, subColor: WH, subUpper: true, subSp: 0.3,
        logo: WH,
      });
    },
  },
  {
    id: 'elegant',
    name: 'Elegant Gold Line',
    color: Y,
    area: { x: 90, y: 172, w: 1020, h: 1270, gap: 16 },
    bg(ctx, ev) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = glowOn(ev.color);
      ctx.lineWidth = 3; ctx.strokeRect(30, 30, CW - 60, CH - 60);
      ctx.lineWidth = 1.5; ctx.strokeRect(46, 46, CW - 92, CH - 92);
    },
    slot: plainSlot(0),
    text(ctx, ev) {
      textBlock(ctx, { ...ev, subtitle: '', showLogo: false }, {
        top: 50, bottom: 168, maxW: 980,
        titleFont: (s) => `italic ${s}px ${SERIF}`, titleSize: 76, titleColor: glowOn(ev.color),
      });
      textBlock(ctx, { ...ev, title: '' }, {
        top: 1444, bottom: 1552, maxW: 980, gap: 16,
        subFont: (s) => `${s}px ${SERIF}`, subSize: 30, subColor: WH, subUpper: true, subSp: 0.3,
        logo: WH, logoH: 26,
      });
    },
  },
  {
    id: 'confetti',
    name: 'Confetti Party',
    color: Y,
    area: { x: 70, y: 70, w: 1060, h: 1320, gap: 24 },
    bg(ctx, ev) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      const rnd = seeded(7);
      const A = glowOn(ev.color);
      const colors = [A, WH, '#8A8A8A', A];
      for (let n = 0; n < 220; n++) {
        const x = rnd() * CW, y = rnd() * CH;
        if (y > 1395 && x > 180 && x < 1020) continue; // keep text readable
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rnd() * Math.PI);
        ctx.fillStyle = colors[n % colors.length];
        if (rnd() < 0.35) { ctx.beginPath(); ctx.arc(0, 0, 4 + rnd() * 5, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-8, -4, 10 + rnd() * 14, 6 + rnd() * 6);
        ctx.restore();
      }
    },
    slot(ctx, img, s) {
      ctx.fillStyle = WH; ctx.fillRect(s.x - 6, s.y - 6, s.w + 12, s.h + 12);
      drawCover(ctx, img, s.x, s.y, s.w, s.h);
    },
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1400, bottom: 1585,
        titleFont: sans(900), titleSize: 80, titleColor: WH,
        subFont: sans('bold'), subSize: 28, subColor: glowOn(ev.color), subUpper: true, subSp: 0.3,
        logo: WH, logoDot: glowOn(ev.color),
      });
    },
  },
];


// ---------- templates inspired by classic film & photo-booth looks ----------
const CREAM = '#EADBC2';
const FILM = '#17100B';
const STAMP = '#FF5B3A';
const hand = (s) => `${s}px ${HAND}`;
/** Film edge print: cream on dark film, near-black on light film. */
const edgeInk = (hex) => (isLight(hex) ? '#2A2018' : CREAM);
const edgeFont = (s) => `bold ${s}px ${SANS}`;

// 11. Contact sheet: dark film, edge print with the event title, date stamps.
const CONTACT_SLOTS = [
  { x: 50, y: 70, w: 530, h: 662 }, { x: 620, y: 70, w: 530, h: 662 },
  { x: 50, y: 820, w: 530, h: 662 }, { x: 620, y: 820, w: 530, h: 662 },
];
FRAMES.push({
  id: 'contact',
  name: 'Contact Sheet',
  color: FILM,
  slots: () => CONTACT_SLOTS,
  single: () => ({ x: 90, y: 90, w: 1020, h: 1275 }),
  bg(ctx, ev) {
    ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(592, 0, 16, CH); ctx.fillRect(0, 768, CW, 14);
  },
  bgSingle(ctx, ev) { ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH); },
  slot: plainSlot(0),
  text(ctx, ev) {
    const CREAM = edgeInk(ev.color);
    const top = (ev.title || 'PICK A PIC').toUpperCase() + '  400';
    const bottom = (ev.subtitle || ev.title || 'PICK A PIC').toUpperCase();
    const nums = ['51', '52', '47', '48'];
    CONTACT_SLOTS.forEach((sl, i) => {
      ctx.font = edgeFont(22); ctx.fillStyle = CREAM; ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      const label = i < 2 ? top : bottom;
      const lw = fitSize(ctx, label, edgeFont, 22, sl.w - 110, 0.08);
      ctx.font = edgeFont(lw);
      drawSpaced(ctx, label, sl.x + 24 + spacedWidth(ctx, label, 0.08 * lw) / 2, sl.y - 18, 0.08 * lw);
      ctx.font = edgeFont(22); ctx.textAlign = 'right';
      ctx.fillText(nums[i], sl.x + sl.w - 20, sl.y - 18);
      ctx.font = `bold 20px ${MONO}`; ctx.fillStyle = STAMP; ctx.textAlign = 'left';
      ctx.fillText(dateStamp(), sl.x + 40, sl.y + sl.h + 30);
      triangle(ctx, sl.x + sl.w * 0.45, sl.y + sl.h + 23, 14, CREAM);
    });
    textBlock(ctx, { ...ev, title: '', subtitle: '' }, {
      top: 1515, bottom: 1595, maxW: 900,
      noteFont: hand, noteSize: 40, noteColor: CREAM, logo: CREAM, logoH: 24,
    });
  },
  textSingle(ctx, ev) {
    const CREAM = edgeInk(ev.color);
    ctx.font = edgeFont(24); ctx.fillStyle = CREAM; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText((ev.title || 'PICK A PIC').toUpperCase() + '  400', 96, 70);
    ctx.textAlign = 'right'; ctx.fillText('51', 1104, 70);
    ctx.font = `bold 26px ${MONO}`; ctx.fillStyle = STAMP; ctx.textAlign = 'left';
    ctx.fillText(dateStamp(), 130, 1405);
    triangle(ctx, 560, 1396, 18, CREAM);
    textBlock(ctx, { ...ev, title: '' }, {
      top: 1430, bottom: 1580, maxW: 1000,
      noteFont: hand, noteSize: 48, noteColor: CREAM,
      subFont: edgeFont, subSize: 26, subColor: CREAM, subUpper: true, subSp: 0.2,
      logo: CREAM, logoH: 26,
    });
  },
});

// 12. Polka-dot photo strip: black & white strip of 4 on cream with dots.
const DOT_BG = '#ECE5D8';
function polkaDots(ctx, skip, paper = DOT_BG) {
  ctx.fillStyle = paper; ctx.fillRect(0, 0, CW, CH);
  ctx.fillStyle = inkOn(paper);
  for (let row = 0, y = 40; y < CH; row++, y += 114) {
    for (let x = row % 2 ? 100 : 214; x < CW + 20; x += 228) {
      if (skip(x, y)) continue;
      ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
    }
  }
}
const STRIP = { x: 380, y: 50, w: 440, h: 1390 };
const STRIP_SLOTS = [0, 1, 2, 3].map((k) => ({ x: 404, y: 76 + k * 338, w: 392, h: 310 }));
FRAMES.push({
  id: 'dotstrip',
  name: 'Polka Dot Strip',
  color: DOT_BG,
  filter: 'bw',
  slots: () => STRIP_SLOTS,
  single: () => ({ x: 170, y: 250, w: 860, h: 680 }),
  bg(ctx, ev) {
    polkaDots(ctx, (x, y) => (x > STRIP.x - 30 && x < STRIP.x + STRIP.w + 30 && y < STRIP.y + STRIP.h + 30)
      || (y > 1430 && x > 160 && x < 1040), ev.color);
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#1C1C1C'; ctx.fillRect(STRIP.x, STRIP.y, STRIP.w, STRIP.h);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 2; ctx.strokeRect(STRIP.x + 6, STRIP.y + 6, STRIP.w - 12, STRIP.h - 12);
  },
  bgSingle(ctx, ev) {
    polkaDots(ctx, (x, y) => (x > 100 && x < 1100 && y > 180 && y < 1000) || (y > 1040 && x > 120 && x < 1080), ev.color);
    ctx.shadowColor = 'rgba(0,0,0,0.25)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#1C1C1C'; ctx.fillRect(140, 220, 920, 740);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  },
  slot(ctx, img, s) {
    drawCover(ctx, img, s.x, s.y, s.w, s.h);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.strokeRect(s.x, s.y, s.w, s.h);
  },
  text(ctx, ev) {
    textBlock(ctx, ev, {
      top: 1448, bottom: 1590, maxW: 860, gap: 12,
      titleFont: (s) => `italic ${s}px ${SERIF}`, titleSize: 60, titleColor: inkOn(ev.color),
      noteFont: hand, noteSize: 38, noteColor: inkOn(ev.color),
      subFont: sans(600), subSize: 22, subColor: softOn(ev.color), subUpper: true, subSp: 0.3,
      logo: inkOn(ev.color), logoDot: dotOn(ev.color), logoH: 24,
    });
  },
  textSingle(ctx, ev) {
    textBlock(ctx, ev, {
      top: 1040, bottom: 1500, maxW: 960, gap: 22,
      titleFont: (s) => `italic ${s}px ${SERIF}`, titleSize: 96, titleColor: inkOn(ev.color),
      noteFont: hand, noteSize: 56, noteColor: inkOn(ev.color),
      subFont: sans(600), subSize: 30, subColor: softOn(ev.color), subUpper: true, subSp: 0.3,
      logo: inkOn(ev.color), logoDot: dotOn(ev.color), logoH: 32,
    });
  },
});

// 13. Handwritten: black film, white handwriting down the middle, doodles.
const SCRIBBLE_SLOTS = [
  { x: 30, y: 40, w: 530, h: 720 }, { x: 640, y: 40, w: 530, h: 720 },
  { x: 30, y: 840, w: 530, h: 720 }, { x: 640, y: 840, w: 530, h: 720 },
];
FRAMES.push({
  id: 'scribble',
  name: 'Handwritten',
  color: '#050505',
  slots: () => SCRIBBLE_SLOTS,
  single: () => ({ x: 100, y: 50, w: 1000, h: 1300 }),
  bg(ctx, ev) {
    ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH);
    asterisk(ctx, 600, 24, 14, inkOn(ev.color), 3);
    asterisk(ctx, 600, 1578, 14, inkOn(ev.color), 3);
  },
  bgSingle(ctx, ev) { ctx.fillStyle = ev.color; ctx.fillRect(0, 0, CW, CH); },
  slot: plainSlot(0),
  text(ctx, ev) {
    const WH = inkOn(ev.color);
    rotatedText(ctx, ev.title, 600, 400, Math.PI / 2, hand, 50, WH, 690, 0.04);
    rotatedText(ctx, ev.subtitle, 600, 1200, Math.PI / 2, hand, 44, WH, 690, 0.04);
    ctx.font = hand(38); ctx.fillStyle = WH; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    if (ev.note) {
      const s = fitSize(ctx, ev.note, hand, 40, 500);
      ctx.font = hand(s);
      ctx.fillText(ev.note, 295, 802);
    } else {
      asterisk(ctx, 295, 800, 16, WH, 3);
    }
    if (ev.showLogo) drawWordmark(ctx, 905, 788, 26, WH);
    else asterisk(ctx, 905, 800, 16, WH, 3);
  },
  textSingle(ctx, ev) {
    const WH = inkOn(ev.color);
    asterisk(ctx, 70, 1470, 18, WH, 3);
    asterisk(ctx, 1130, 1470, 18, WH, 3);
    textBlock(ctx, ev, {
      top: 1370, bottom: 1585, maxW: 960, gap: 12,
      titleFont: hand, titleSize: 56, titleColor: WH,
      noteFont: hand, noteSize: 44, noteColor: WH,
      subFont: hand, subSize: 34, subColor: softOn(ev.color),
      logo: WH, logoH: 22,
    });
  },
});

// 14. Staggered film: two strips at different heights, edge print between.
const STAG_SLOTS = [
  { x: 70, y: 280, w: 480, h: 590 }, { x: 650, y: 70, w: 480, h: 590 },
  { x: 70, y: 900, w: 480, h: 590 }, { x: 650, y: 690, w: 480, h: 590 },
];
FRAMES.push({
  id: 'staggered',
  name: 'Staggered Film',
  color: FILM,
  slots: () => STAG_SLOTS,
  single: () => ({ x: 120, y: 80, w: 960, h: 1180 }),
  bg(ctx, ev) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = ev.color;
    ctx.fillRect(50, 255, 520, 1260);
    ctx.fillRect(630, 45, 520, 1260);
    ctx.fillStyle = '#000';
    ctx.fillRect(50, 878, 520, 14); ctx.fillRect(630, 668, 520, 14);
  },
  bgSingle(ctx, ev) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = ev.color; ctx.fillRect(90, 50, 1020, 1240);
  },
  slot: plainSlot(0),
  text(ctx, ev) {
    const CREAM = edgeInk(ev.color);
    const edge = (ev.title || 'PICK A PIC').toUpperCase() + '  800-2';
    [[600, 470, '11'], [600, 1090, '12']].forEach(([x, y, n]) => {
      rotatedText(ctx, edge, x, y, Math.PI / 2, edgeFont, 20, CREAM, 520, 0.1);
      rotatedText(ctx, n, x, y - 300, Math.PI / 2, edgeFont, 20, CREAM, 60);
      triangle(ctx, x - 7, y + 300, 12, CREAM);
    });
    // title in the empty top-left corner, the rest in the bottom-right corner
    textBlock(ctx, { title: ev.title, showLogo: false }, {
      cx: 310, top: 70, bottom: 250, maxW: 470,
      titleFont: hand, titleSize: 60, titleColor: WH,
    });
    textBlock(ctx, { ...ev, title: '' }, {
      cx: 890, top: 1310, bottom: 1580, maxW: 470, gap: 14,
      noteFont: hand, noteSize: 46, noteColor: WH,
      subFont: edgeFont, subSize: 24, subColor: edgeInk(K), subUpper: true, subSp: 0.2,
      logo: WH, logoH: 24,
    });
  },
  textSingle(ctx, ev) {
    const CREAM = edgeInk(ev.color);
    rotatedText(ctx, (ev.title || 'PICK A PIC').toUpperCase() + '  800-2', 105, 670, -Math.PI / 2, edgeFont, 18, CREAM, 900, 0.1);
    textBlock(ctx, ev, {
      top: 1310, bottom: 1590, maxW: 1000, gap: 14,
      titleFont: hand, titleSize: 70, titleColor: WH,
      noteFont: hand, noteSize: 48, noteColor: WH,
      subFont: edgeFont, subSize: 26, subColor: CREAM, subUpper: true, subSp: 0.2,
      logo: WH, logoH: 26,
    });
  },
});

// 15. Newspaper collage: tilted black & white film strip on newsprint.
function newsprint(ctx, paper = '#DADAD6') {
  const rnd = seeded(11);
  ctx.fillStyle = paper; ctx.fillRect(0, 0, CW, CH);
  const words = ['the daily pic', 'horoscopes', 'crossword', 'weather', 'spring', 'society', 'late edition', 'what’s on'];
  for (let col = 0; col < 6; col++) {
    const x0 = 14 + col * 198, w = 182;
    let y = 10 + rnd() * 40;
    while (y < CH - 20) {
      const t = rnd();
      if (t < 0.5) { // paragraph
        const lines = 6 + Math.floor(rnd() * 10);
        ctx.fillStyle = '#9A9A97';
        for (let l = 0; l < lines && y < CH; l++, y += 12) ctx.fillRect(x0, y, l === lines - 1 ? w * (0.3 + rnd() * 0.5) : w, 6);
      } else if (t < 0.7) { // headline
        ctx.fillStyle = '#4A4A48';
        ctx.font = `bold ${26 + Math.floor(rnd() * 22)}px ${SERIF}`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        const word = words[Math.floor(rnd() * words.length)];
        const fs = fitSize(ctx, word, (s) => `bold ${s}px ${SERIF}`, 48, w);
        ctx.font = `bold ${fs}px ${SERIF}`;
        ctx.fillText(word, x0, y);
        y += fs + 10;
      } else if (t < 0.85) { // picture
        const h = 110 + rnd() * 120;
        ctx.fillStyle = '#B4B4B0'; ctx.fillRect(x0, y, w, h);
        ctx.fillStyle = '#8E8E8A';
        ctx.beginPath(); ctx.arc(x0 + w * (0.3 + rnd() * 0.4), y + h * 0.55, h * 0.25, 0, Math.PI * 2); ctx.fill();
        y += h + 8;
      } else { // crossword
        const n = 9, c = w / n;
        for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
          ctx.fillStyle = rnd() < 0.22 ? '#2E2E2C' : '#F0F0EC';
          ctx.fillRect(x0 + q * c + 1, y + r * c + 1, c - 2, c - 2);
        }
        y += w + 8;
      }
      ctx.fillStyle = '#6E6E6B'; ctx.fillRect(x0, y + 4, w, 1.5);
      y += 16;
    }
  }
  // a light wash on top makes the print look faded
  ctx.fillStyle = paper === '#DADAD6' ? 'rgba(230,230,226,0.35)' : withAlpha(paper, 0.35); ctx.fillRect(0, 0, CW, CH);
}

function filmPiece(ctx, cx, cy, w, h, angle, holeRows) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#101010'; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#F4F4F2';
  const step = h / holeRows;
  for (let k = 0; k < holeRows; k++) {
    const y = -h / 2 + step * k + step / 2 - 16;
    roundRect(ctx, -w / 2 + 18, y, 40, 32, 8); ctx.fill();
    roundRect(ctx, w / 2 - 58, y, 40, 32, 8); ctx.fill();
  }
  ctx.restore();
}

function cameraSticker(ctx, cx, cy, angle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.lineJoin = 'round';
  const body = () => { roundRect(ctx, -120, -60, 240, 150, 16); };
  const hump = () => { ctx.beginPath(); ctx.moveTo(-50, -60); ctx.lineTo(-34, -100); ctx.lineTo(34, -100); ctx.lineTo(50, -60); ctx.closePath(); };
  // white sticker outline
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 22;
  body(); ctx.stroke(); hump(); ctx.stroke();
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#2A2A2A'; body(); ctx.fill(); hump(); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#BDBDB8'; ctx.fillRect(-120, -60, 240, 34);
  ctx.fillStyle = '#2A2A2A'; ctx.fillRect(-90, -76, 30, 16); // shutter button
  ctx.fillStyle = '#E8E8E4'; ctx.fillRect(70, -52, 32, 20); // viewfinder
  [[60, '#111'], [48, '#5E5E5E'], [34, '#1D1D1D'], [12, '#A0A0A0']].forEach(([r, c]) => {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 20, r, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
}

const NEWS = { cx: 600, cy: 790, w: 600, h: 1460, angle: -0.06 };
const NEWS_SLOTS = [0, 1, 2, 3].map((k) => {
  const ly = -NEWS.h / 2 + 30 + 168 + k * 356; // centre of each window along the strip
  return {
    x: NEWS.cx - Math.sin(NEWS.angle) * ly - 220,
    y: NEWS.cy + Math.cos(NEWS.angle) * ly - 168,
    w: 440, h: 336, angle: NEWS.angle,
  };
});
FRAMES.push({
  id: 'newspaper',
  name: 'Newspaper Collage',
  color: '#DADAD6',
  filter: 'bw',
  slots: () => NEWS_SLOTS,
  single: () => ({ x: 160, y: 380, w: 880, h: 672, angle: -0.04 }),
  bg(ctx, ev) {
    newsprint(ctx, ev.color);
    filmPiece(ctx, NEWS.cx, NEWS.cy, NEWS.w, NEWS.h, NEWS.angle, 20);
    cameraSticker(ctx, 1040, 1080, 0.14);
  },
  bgSingle(ctx, ev) {
    newsprint(ctx, ev.color);
    filmPiece(ctx, 600, 716, 1080, 780, -0.04, 10);
  },
  slot(ctx, img, s) {
    drawCover(ctx, img, s.x, s.y, s.w, s.h);
  },
  text(ctx, ev) {
    if (ev.title) {
      ctx.font = `bold 64px ${SERIF}`;
      const ts = fitSize(ctx, ev.title, (sz) => `bold ${sz}px ${SERIF}`, 64, 380);
      ctx.font = `bold ${ts}px ${SERIF}`;
      const tw = Math.min(400, ctx.measureText(ev.title).width + 60);
      paperLabel(ctx, 190, 380, tw, ts + 50, -0.1, 3);
      rotatedText(ctx, ev.title, 190, 382, -0.1, (sz) => `bold ${sz}px ${SERIF}`, ts, K, 380);
    }
    if (ev.note) {
      paperLabel(ctx, 1000, 640, 330, 120, 0.08, 5);
      rotatedText(ctx, ev.note, 1000, 640, 0.08, hand, 40, K, 290);
    }
    if (ev.subtitle) {
      paperLabel(ctx, 230, 1430, 360, 70, 0.05, 9);
      rotatedText(ctx, ev.subtitle.toUpperCase(), 230, 1431, 0.05, sans('bold'), 24, K, 320, 0.15);
    }
    if (ev.showLogo) {
      ctx.fillStyle = '#FBFBF8'; ctx.fillRect(950, 1530, 220, 50);
      drawWordmark(ctx, 1060, 1541, 28, K);
    }
  },
  textSingle(ctx, ev) {
    if (ev.title) {
      paperLabel(ctx, 600, 210, 720, 150, -0.03, 3);
      rotatedText(ctx, ev.title, 600, 212, -0.03, (sz) => `bold ${sz}px ${SERIF}`, 96, K, 660);
    }
    const lower = [ev.note, ev.subtitle && ev.subtitle.toUpperCase()].filter(Boolean);
    if (lower.length) {
      paperLabel(ctx, 600, 1240, 760, lower.length > 1 ? 170 : 100, 0.03, 9);
      if (lower.length > 1) {
        rotatedText(ctx, ev.note, 600, 1205, 0.03, hand, 52, K, 700);
        rotatedText(ctx, lower[1], 600, 1275, 0.03, sans('bold'), 30, K, 700, 0.15);
      } else {
        rotatedText(ctx, lower[0], 600, 1242, 0.03, ev.note ? hand : sans('bold'), ev.note ? 52 : 32, K, 700, ev.note ? 0 : 0.15);
      }
    }
    if (ev.showLogo) {
      ctx.fillStyle = '#FBFBF8'; ctx.fillRect(490, 1470, 220, 50);
      drawWordmark(ctx, 600, 1481, 28, K);
    }
  },
});

export function getFrame(id) {
  return FRAMES.find((f) => f.id === id) || FRAMES[0];
}

function frameSlots(frame) {
  return frame.slots ? frame.slots() : gridSlots(frame.area);
}
function frameSingle(frame) {
  if (frame.single) return frame.single();
  const a = frame.area;
  return { x: a.x, y: a.y, w: a.w, h: a.h };
}

/** Width / height of this frame's photo boxes: the camera captures this shape. */
export function frameAspect(frame) {
  if (frame.aspect) return frame.aspect;
  const s = frameSlots(frame)[0];
  return s.w / s.h;
}

// Black & white versions of photos, made once per photo (canvas filters are
// not available on older iPads).
const grayCache = new WeakMap();
function gray(img) {
  if (!img) return img;
  let g = grayCache.get(img);
  if (g) return g;
  g = document.createElement('canvas');
  g.width = img.width; g.height = img.height;
  const x = g.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    // luminance with a touch of contrast, like photo-booth paper
    let v = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
    v = Math.max(0, Math.min(255, (v - 128) * 1.12 + 128));
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  x.putImageData(d, 0, 0);
  grayCache.set(img, g);
  return g;
}
const prep = (frame, img) => (frame.filter === 'bw' ? gray(img) : img);
/** The photo as this frame shows it (black & white frames turn it grey). */
export const prepPhoto = prep;

// Backgrounds never change, so each one is drawn once and reused (this keeps
// GIF making quick on older iPads).
const bgCache = new Map();
function drawBg(ctx, frame, ev, single) {
  const fn = (single && frame.bgSingle) || frame.bg;
  const key = frame.id + (single && frame.bgSingle ? ':single' : '') + ev.color;
  let c = bgCache.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    fn(c.getContext('2d'), ev);
    if (bgCache.size > 12) bgCache.delete(bgCache.keys().next().value);
    bgCache.set(key, c);
  }
  ctx.drawImage(c, 0, 0, CW, CH);
}

function drawSlot(ctx, frame, img, s, i) {
  if (!s.angle) { frame.slot(ctx, img, s, i); return; }
  ctx.save();
  ctx.translate(s.x + s.w / 2, s.y + s.h / 2);
  ctx.rotate(s.angle);
  frame.slot(ctx, img, { x: -s.w / 2, y: -s.h / 2, w: s.w, h: s.h }, i);
  ctx.restore();
}

/** Colors offered for frames (the iPad booth and the phone app use the same list). */
export const FRAME_COLORS = [
  ['#FFD400', 'Yellow'], ['#FF8A3D', 'Orange'], ['#E63946', 'Red'], ['#FF5FA2', 'Pink'],
  ['#F7C6D4', 'Blush'], ['#8E5CF7', 'Purple'], ['#C7B8FF', 'Lilac'], ['#2F5BEA', 'Blue'],
  ['#4FC3F7', 'Sky'], ['#00A896', 'Teal'], ['#3DDC97', 'Mint'], ['#C9A227', 'Gold'],
  ['#EADBC2', 'Cream'], ['#FFFFFF', 'White'], ['#0B0B0B', 'Black'],
];

/** The frame's main color: the one chosen (ev.color), or its original. */
export function frameColor(frame, ev = {}) {
  return /^#[0-9a-f]{6}$/i.test(ev.color || '') ? ev.color : (frame.color || K);
}
const withColor = (frame, ev) => ({ ...ev, color: frameColor(frame, ev) });

/** All four photos in the frame. */
export function renderComposite(ctx, photos, frame, ev) {
  ev = withColor(frame, ev);
  ctx.save();
  drawBg(ctx, frame, ev, false);
  frameSlots(frame).forEach((s, i) => drawSlot(ctx, frame, prep(frame, photos[i]), s, i));
  frame.text(ctx, ev);
  ctx.restore();
}

/** One photo, big (used for the GIF frames). */
export function renderSingle(ctx, img, frame, ev) {
  ev = withColor(frame, ev);
  ctx.save();
  drawBg(ctx, frame, ev, true);
  drawSlot(ctx, frame, prep(frame, img), frameSingle(frame), -1);
  (frame.textSingle || frame.text)(ctx, ev);
  ctx.restore();
}

// Grey stand-in photos for previews in the admin screens.
let placeholders = null;
export function placeholderPhotos() {
  if (placeholders) return placeholders;
  const tones = [['#4a4a4a', '#2b2b2b'], ['#5a5a5a', '#333'], ['#3f3f3f', '#262626'], ['#606060', '#3a3a3a']];
  placeholders = tones.map(([a, b], i) => {
    const c = document.createElement('canvas');
    c.width = 480; c.height = 600;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 600);
    g.addColorStop(0, a); g.addColorStop(1, b);
    x.fillStyle = g; x.fillRect(0, 0, 480, 600);
    x.fillStyle = 'rgba(255,255,255,0.18)';
    const ox = [0, -30, 25, 10][i];
    x.beginPath(); x.arc(240 + ox, 250, 85, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(240 + ox, 560, 175, 190, 0, Math.PI, 0); x.fill();
    return c;
  });
  return placeholders;
}
