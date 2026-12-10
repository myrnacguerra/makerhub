// The 10 frame templates. Every frame is drawn on a 1200 x 1600 canvas (3:4).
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
 * Centres the event title, subtitle and (optional) logo vertically between
 * o.top and o.bottom.
 */
function textBlock(ctx, ev, o) {
  const items = [];
  const add = (raw, upper, font, size, color, spEm) => {
    const text = (upper ? (raw || '').toUpperCase() : (raw || '')).trim();
    if (!text) return;
    const s = fitSize(ctx, text, font, size, o.maxW ?? 1040, spEm || 0);
    ctx.font = font(s);
    const m = ctx.measureText(text);
    items.push({
      text, font: font(s), color, sp: (spEm || 0) * s,
      asc: m.actualBoundingBoxAscent || s * 0.75,
      desc: m.actualBoundingBoxDescent || s * 0.2,
    });
  };
  add(ev.title, o.titleUpper, o.titleFont, o.titleSize, o.titleColor, o.titleSp);
  add(ev.subtitle, o.subUpper, o.subFont, o.subSize, o.subColor, o.subSp);
  if (ev.showLogo && o.logo) items.push({ logo: true, h: o.logoH || 30 });
  if (!items.length) return;

  const gap = o.gap ?? 18;
  const heights = items.map((it) => (it.logo ? it.h : it.asc + it.desc));
  const total = heights.reduce((a, b) => a + b, 0) + gap * (items.length - 1);
  let y = o.top + (o.bottom - o.top - total) / 2;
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
}

const sans = (w) => (s) => `${w} ${s}px ${SANS}`;
const plainSlot = (r = 0) => (ctx, img, s) => drawCover(ctx, img, s.x, s.y, s.w, s.h, r);

// ---------- the 10 frames ----------
export const FRAMES = [
  {
    id: 'noir',
    name: 'Classic Noir',
    area: { x: 60, y: 60, w: 1080, h: 1344, gap: 24 },
    bg(ctx) { ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH); },
    slot: plainSlot(0),
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1404, bottom: 1585,
        titleFont: sans('bold'), titleSize: 78, titleColor: WH,
        subFont: sans(600), subSize: 28, subColor: Y, subUpper: true, subSp: 0.28,
        logo: WH,
      });
    },
  },
  {
    id: 'gallery',
    name: 'Gallery White',
    area: { x: 70, y: 70, w: 1060, h: 1320, gap: 20 },
    bg(ctx) {
      ctx.fillStyle = WH; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = K; ctx.lineWidth = 2; ctx.strokeRect(30, 30, CW - 60, CH - 60);
    },
    slot: plainSlot(0),
    text(ctx, ev) {
      textBlock(ctx, ev, {
        top: 1390, bottom: 1570,
        titleFont: sans(300), titleSize: 80, titleColor: K, titleSp: 0.02,
        subFont: sans(600), subSize: 26, subColor: '#6B6B6B', subUpper: true, subSp: 0.35,
        logo: K,
      });
    },
  },
  {
    id: 'pop',
    name: 'Yellow Pop',
    area: { x: 56, y: 56, w: 1074, h: 1336, gap: 40 },
    bg(ctx) { ctx.fillStyle = Y; ctx.fillRect(0, 0, CW, CH); },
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
        titleFont: (s) => `italic 900 ${s}px ${SANS}`, titleSize: 90, titleColor: K, titleUpper: true,
        subFont: sans('bold'), subSize: 28, subColor: K, subUpper: true, subSp: 0.3,
        logo: K, logoDot: WH,
      });
    },
  },
  {
    id: 'film',
    name: 'Film Strip',
    area: { x: 90, y: 80, w: 1020, h: 1262, gap: 22 },
    bg(ctx) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = '#EDEDED';
      for (let y = 26; y < CH - 40; y += 64) {
        roundRect(ctx, 22, y, 36, 42, 7); ctx.fill();
        roundRect(ctx, CW - 58, y, 36, 42, 7); ctx.fill();
      }
      ctx.fillStyle = Y;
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
        titleFont: sans('bold'), titleSize: 72, titleColor: WH,
        subFont: (s) => `bold ${s}px ${MONO}`, subSize: 30, subColor: Y, subUpper: true, subSp: 0.12,
        logo: WH,
      });
    },
  },
  {
    id: 'polaroid',
    name: 'Instant Snaps',
    area: { x: 80, y: 60, w: 1040, h: 1380, gap: 44 },
    bg(ctx) { ctx.fillStyle = '#F4F4F1'; ctx.fillRect(0, 0, CW, CH); },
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
        titleFont: (s) => `${s}px ${HAND}`, titleSize: 72, titleColor: K,
        subFont: (s) => `${s}px ${HAND}`, subSize: 34, subColor: '#555',
        logo: K, logoH: 26,
      });
    },
  },
  {
    id: 'hazard',
    name: 'Bold Stripes',
    area: { x: 84, y: 84, w: 1032, h: 1288, gap: 20 },
    bg(ctx) {
      ctx.fillStyle = Y; ctx.fillRect(0, 0, CW, CH);
      ctx.save();
      ctx.fillStyle = K;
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
    area: { x: 64, y: 64, w: 1072, h: 1340, gap: 28 },
    bg(ctx) {
      ctx.fillStyle = Y; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = K;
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
        titleFont: sans(900), titleSize: 84, titleColor: K,
        subFont: sans('bold'), subSize: 28, subColor: K, subUpper: true, subSp: 0.3,
        logo: K, logoDot: WH,
      });
    },
  },
  {
    id: 'marquee',
    name: 'Marquee Lights',
    area: { x: 110, y: 110, w: 980, h: 1220, gap: 20 },
    bg(ctx) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      ctx.fillStyle = Y; roundRect(ctx, 22, 22, CW - 44, CH - 44, 44); ctx.fill();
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
        titleFont: sans(900), titleSize: 80, titleColor: Y, titleUpper: true, glow: 'rgba(255,212,0,0.6)',
        subFont: sans('bold'), subSize: 28, subColor: WH, subUpper: true, subSp: 0.3,
        logo: WH,
      });
    },
  },
  {
    id: 'elegant',
    name: 'Elegant Gold Line',
    area: { x: 90, y: 172, w: 1020, h: 1270, gap: 16 },
    bg(ctx) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      ctx.strokeStyle = Y;
      ctx.lineWidth = 3; ctx.strokeRect(30, 30, CW - 60, CH - 60);
      ctx.lineWidth = 1.5; ctx.strokeRect(46, 46, CW - 92, CH - 92);
    },
    slot: plainSlot(0),
    text(ctx, ev) {
      textBlock(ctx, { ...ev, subtitle: '', showLogo: false }, {
        top: 50, bottom: 168, maxW: 980,
        titleFont: (s) => `italic ${s}px ${SERIF}`, titleSize: 76, titleColor: Y,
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
    area: { x: 70, y: 70, w: 1060, h: 1320, gap: 24 },
    bg(ctx) {
      ctx.fillStyle = K; ctx.fillRect(0, 0, CW, CH);
      const rnd = seeded(7);
      const colors = [Y, WH, '#8A8A8A', Y];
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
        subFont: sans('bold'), subSize: 28, subColor: Y, subUpper: true, subSp: 0.3,
        logo: WH,
      });
    },
  },
];

export function getFrame(id) {
  return FRAMES.find((f) => f.id === id) || FRAMES[0];
}

/** 2x2 grid with all four photos. */
export function renderComposite(ctx, photos, frame, ev) {
  ctx.save();
  frame.bg(ctx, ev);
  gridSlots(frame.area).forEach((s, i) => frame.slot(ctx, photos[i], s, i));
  frame.text(ctx, ev);
  ctx.restore();
}

/** One photo filling the whole photo area (used for the GIF frames). */
export function renderSingle(ctx, img, frame, ev) {
  const a = frame.area;
  ctx.save();
  frame.bg(ctx, ev);
  frame.slot(ctx, img, { x: a.x, y: a.y, w: a.w, h: a.h }, -1);
  frame.text(ctx, ev);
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
