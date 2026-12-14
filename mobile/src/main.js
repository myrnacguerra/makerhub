// Pick a Pic for phones and tablets (App Store / Google Play version).
// One person, their own device: pick a frame, take 4 photos, save a photo or a
// stop-motion GIF. Free: 3 frames, a small watermark and an ad between
// sessions. Pro (one-time purchase): every frame, your own text, no watermark,
// no ads. The frames, logo and GIF code are shared with the iPad booth.
import { FRAMES, getFrame, frameAspect, frameColor, renderComposite, placeholderPhotos, prepPhoto, CW, CH } from '../../public/frames.js';
import { lockupSVG, drawWordmark } from '../../public/logo.js';
import { GIFEncoder, quantize, applyPalette } from '../../public/vendor/gifenc.esm.js';
import { FREE_FRAMES, LINKS, COLORS } from './config.js';
import {
  isNative, initChrome, tap, shareBlob, pro, onProChange, initStore, buyPro, restorePro,
  initAds, maybeShowAd, adPrivacyChoices, loadSaved, save, loadPro,
} from './native.js';

const $ = (s, el = document) => el.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Cancelled extends Error {}

const SHOTS = 4;
const PHOTO_LONG = 1200;
const GIF_LONG = 960;
const GIF_STEP = 400;

// ---------- saved choices ----------
// The chosen frame, its color, the text and the timer are saved on the phone
// and stay that way (also after closing the app or restarting the phone)
// until the person changes them. Nothing expires.
const PREFS_KEY = 'pap.mobile.prefs';
const prefs = {
  frameId: FREE_FRAMES[0], delay: 3, facing: 'user', sound: true,
  title: '', line2: '', logo: true,
  colors: {}, // frame id -> chosen color ('#RRGGBB'); missing = the frame's own color
};
const savePrefs = () => save(PREFS_KEY, prefs);
const colorOf = (f) => prefs.colors[f.id] || null;

// Free frames first, then the rest.
const ORDER = [
  ...FREE_FRAMES.map(getFrame),
  ...FRAMES.filter((f) => !FREE_FRAMES.includes(f.id)),
];
const isLocked = (f) => !pro.active && !FREE_FRAMES.includes(f.id);
const frame = () => getFrame(prefs.frameId);

function today() {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}.${d.getFullYear()}`;
}

/** The text printed on the frame. */
function frameText(f = frame()) {
  const color = colorOf(f) || undefined;
  if (!pro.active) return { title: '', subtitle: today(), note: '', showLogo: true, color };
  return { title: prefs.title.trim(), subtitle: prefs.line2.trim() || today(), note: '', showLogo: prefs.logo, color };
}

// ---------- screens ----------
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `s-${id}`));
  document.body.dataset.screen = id;
  layout();
}

// Boxes that must keep an exact shape (camera, finished picture) are sized
// here, so they fit any phone or tablet, upright or sideways.
function fitInto(box, el, ar) {
  const w = box.clientWidth, h = box.clientHeight;
  if (!w || !h) return;
  let W = w, H = w / ar;
  if (H > h) { H = h; W = h * ar; }
  el.style.width = `${Math.floor(W)}px`;
  el.style.height = `${Math.floor(H)}px`;
}
function layout() {
  const screen = document.body.dataset.screen;
  if (screen === 'cap') fitInto($('.cam-stage'), $('.cam-wrap'), frameAspect(frame()));
  if (screen === 'review' || screen === 'result') {
    document.querySelectorAll(`#s-${screen} .out-slot`).forEach((slot) => fitInto(slot, slot.firstElementChild, +slot.dataset.ar || 0.75));
  }
}
new ResizeObserver(() => layout()).observe(document.body);

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function openSheet(id) { $(`#${id}`).hidden = false; }
function closeSheet(id) { $(`#${id}`).hidden = true; }
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => closeSheet(b.dataset.close); });
document.querySelectorAll('.sheet').forEach((s) => {
  s.addEventListener('click', (e) => { if (e.target === s) s.hidden = true; });
});

// ---------- watermark (free version) ----------
function drawWatermark(ctx, W, H) {
  const u = W / 1200;
  const h = 64 * u, w = 300 * u, m = 26 * u;
  const x = W - w - m, y = H - h - m;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = '#0B0B0B';
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x, y, w, h, h / 2) : ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.globalAlpha = 1;
  drawWordmark(ctx, x + w / 2, y + h * 0.27, h * 0.46);
  ctx.restore();
}

/** The finished frame with all 4 photos, at full size (1200 x 1600). */
function renderFinal(ctx, photos) {
  renderComposite(ctx, photos, frame(), frameText());
  if (!pro.active) drawWatermark(ctx, ctx.canvas.width, ctx.canvas.height);
}

// ---------- home ----------
function renderHome() {
  const f = frame();
  const c = $('#home-canvas');
  const ctx = c.getContext('2d');
  ctx.setTransform(c.width / CW, 0, 0, c.height / CH, 0, 0);
  renderComposite(ctx, placeholderPhotos(), f, frameText());
  if (!pro.active) drawWatermark(ctx, c.width, c.height);
  $('#frame-name').textContent = f.name;
  const locked = isLocked(f);
  $('#home-lock').hidden = !locked;
  $('#btn-start').textContent = locked ? `Unlock with Pro` : 'Start';
  $('#btn-start').classList.toggle('btn-outline', locked);
  $('#btn-pro').hidden = pro.active;
  $('#pro-badge').hidden = !pro.active;
  document.querySelectorAll('#seg-delay button').forEach((b) => b.classList.toggle('on', +b.dataset.v === prefs.delay));
  document.querySelectorAll('.strip-item').forEach((b) => {
    b.classList.toggle('on', b.dataset.id === f.id);
    $('.lock', b).hidden = !isLocked(getFrame(b.dataset.id));
  });
  renderSwatches();
}

// ---------- frame color ----------
function drawThumb(c, f) {
  const ctx = c.getContext('2d');
  ctx.setTransform(c.width / CW, 0, 0, c.height / CH, 0, 0);
  renderComposite(ctx, placeholderPhotos(), f, { title: 'Pick a Pic', subtitle: today(), showLogo: true, color: colorOf(f) || undefined });
}

function buildSwatches() {
  const row = $('#swatches');
  row.innerHTML = '';
  const add = (hex, label, cls = '') => {
    const b = document.createElement('button');
    b.className = `swatch ${cls}`.trim();
    b.dataset.hex = hex;
    b.setAttribute('aria-label', label);
    b.title = label;
    if (hex) b.style.setProperty('--c', hex);
    b.onclick = () => setColor(hex || null);
    row.append(b);
  };
  add('', 'Original colors', 'original');
  COLORS.forEach(([hex, name]) => add(hex, name));
  // any other color, with the phone's own color picker
  const custom = document.createElement('label');
  custom.className = 'swatch custom';
  custom.title = 'Pick any color';
  custom.innerHTML = '<input id="color-any" type="color" aria-label="Pick any color">';
  row.append(custom);
  $('#color-any').addEventListener('input', (e) => setColor(e.target.value.toUpperCase()));
}

function setColor(hex) {
  const f = frame();
  if (hex && hex.toUpperCase() === frameColor(f).toUpperCase()) hex = null; // same as original
  if (hex) prefs.colors[f.id] = hex.toUpperCase(); else delete prefs.colors[f.id];
  savePrefs();
  tap();
  const thumb = $(`.strip-item[data-id="${f.id}"] canvas`);
  if (thumb) drawThumb(thumb, f);
  renderHome();
}

function renderSwatches() {
  const f = frame();
  const chosen = colorOf(f);
  const known = COLORS.some(([hex]) => hex === chosen);
  document.querySelectorAll('#swatches .swatch').forEach((b) => {
    const hex = b.dataset.hex;
    const on = b.classList.contains('custom') ? !!chosen && !known : (hex || null) === chosen;
    b.classList.toggle('on', on);
  });
  $('.swatch.original').style.setProperty('--c', frameColor(f));
  const custom = $('.swatch.custom');
  custom.style.setProperty('--c', chosen && !known ? chosen : 'transparent');
  $('#color-any').value = (chosen || frameColor(f)).toLowerCase();
  $('#color-name').textContent = chosen ? (COLORS.find(([hex]) => hex === chosen)?.[1] || 'Your color') : 'Original';
}

function buildStrip() {
  const strip = $('#frame-strip');
  strip.innerHTML = '';
  const ph = placeholderPhotos();
  ORDER.forEach((f) => {
    const b = document.createElement('button');
    b.className = 'strip-item';
    b.dataset.id = f.id;
    b.setAttribute('aria-label', f.name);
    const c = document.createElement('canvas');
    c.width = 150; c.height = 200;
    drawThumb(c, f);
    const lock = document.createElement('span');
    lock.className = 'lock';
    lock.textContent = 'PRO';
    b.append(c, lock);
    b.onclick = () => {
      tap();
      prefs.frameId = f.id;
      savePrefs();
      renderHome();
      b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    };
    strip.append(b);
  });
}

document.querySelectorAll('#seg-delay button').forEach((b) => {
  b.onclick = () => { prefs.delay = +b.dataset.v; savePrefs(); renderHome(); };
});

$('#btn-start').onclick = () => {
  audio.unlock();
  if (isLocked(frame())) { openPro(); return; }
  openCapture();
};
$('#btn-pro').onclick = () => openPro();
$('#btn-text').onclick = () => {
  if (!pro.active) { openPro('Your own text is part of Pro.'); return; }
  $('#tx-title').value = prefs.title;
  $('#tx-line2').value = prefs.line2;
  $('#tx-line2').placeholder = today();
  $('#tx-logo').checked = prefs.logo;
  openSheet('text-sheet');
};
$('#text-form').onsubmit = (e) => {
  e.preventDefault();
  prefs.title = $('#tx-title').value.slice(0, 28);
  prefs.line2 = $('#tx-line2').value.slice(0, 32);
  prefs.logo = $('#tx-logo').checked;
  savePrefs();
  closeSheet('text-sheet');
  renderHome();
};

// ---------- Pro ----------
function openPro(reason = '') {
  $('#pro-reason').textContent = reason;
  $('#pro-reason').hidden = !reason;
  $('#pro-buy').textContent = `Unlock Pro forever · ${pro.price}`;
  $('#pro-buy').disabled = false;
  openSheet('pro-sheet');
}

$('#pro-buy').onclick = async () => {
  const btn = $('#pro-buy');
  btn.disabled = true;
  btn.textContent = 'One moment…';
  try {
    const r = await buyPro();
    if (r === 'ok') {
      closeSheet('pro-sheet');
      toast('Pro unlocked. Thank you! 💛', 3500);
    } else if (r === 'unavailable') {
      toast(isNative ? 'The store is not available right now. Please try again later.' : 'Purchases work in the app from the App Store or Google Play.', 4000);
    }
  } catch (e) {
    console.error(e);
    toast('The purchase did not go through. You were not charged.', 4000);
  }
  btn.disabled = false;
  btn.textContent = `Unlock Pro forever · ${pro.price}`;
};

$('#pro-restore').onclick = async () => {
  try {
    if (await restorePro()) { closeSheet('pro-sheet'); toast('Pro restored ✓'); }
    else toast('No earlier purchase was found for this account.', 3500);
  } catch (e) {
    console.error(e);
    toast('Could not reach the store. Please try again.');
  }
};
$('#pro-privacy').href = LINKS.privacy;
$('#pro-terms').href = LINKS.terms;
$('#about-privacy').href = LINKS.privacy;
$('#about-support').href = LINKS.support;
$('#btn-about').onclick = () => openSheet('about-sheet');
$('#about-ads').onclick = async () => {
  if (!(await adPrivacyChoices())) toast('There are no ad privacy choices to change here.');
};

onProChange(() => { buildStrip(); renderHome(); });

// ---------- sound ----------
const audio = {
  ctx: null,
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    this.ctx?.resume?.();
  },
  beep(freq = 660) {
    const c = this.ctx;
    if (!c || !prefs.sound) return;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.18);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + 0.2);
  },
  shutter() {
    const c = this.ctx;
    if (!c || !prefs.sound) return;
    const len = Math.floor(c.sampleRate * 0.14);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = 0.5;
    src.buffer = buf;
    src.connect(g).connect(c.destination);
    src.start();
  },
};

// ---------- camera ----------
const session = { token: 0, photos: [], stream: null, format: null, blob: null, url: null };

async function startCamera() {
  stopCamera();
  const v = $('#cam');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: prefs.facing, width: { ideal: 1920 }, height: { ideal: 1440 } },
    audio: false,
  });
  session.stream = stream;
  v.srcObject = stream;
  v.classList.toggle('mirror', prefs.facing === 'user');
  await v.play().catch(() => {});
}

function stopCamera() {
  session.stream?.getTracks().forEach((t) => t.stop());
  session.stream = null;
  const v = $('#cam');
  if (v) v.srcObject = null;
}

async function waitVideo(check) {
  const v = $('#cam');
  for (let i = 0; i < 120 && !v.videoWidth; i++) { check(); await sleep(50); }
  if (!v.videoWidth) throw new Error('Camera is not ready');
}

function grabFrame(w, h) {
  const v = $('#cam');
  const vw = v.videoWidth, vh = v.videoHeight;
  const target = w / h;
  let sw = vw, sh = vh;
  if (vw / vh > target) sw = vh * target; else sh = vw / target;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (prefs.facing === 'user') { ctx.translate(w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
  return c;
}

// ---------- capture ----------
const POSES = ['Silly faces!', 'Strike a pose!', 'Look surprised!', 'Group hug!', 'Point at the camera!', 'Blow a kiss!', 'Best dance move!', 'Peace signs!', 'Act cool!', 'Big laugh!'];
function posePlan() {
  const middle = [...POSES].sort(() => Math.random() - 0.5).slice(0, SHOTS - 2);
  return ['Big smile!', ...middle, 'Go wild!'];
}

function setDots(n, done = -1) {
  document.querySelectorAll('#cap-dots i').forEach((d, i) => {
    d.classList.toggle('now', i === n);
    d.classList.toggle('done', i <= done);
  });
}

function capMsg(text) { $('#cap-msg').textContent = text; }

async function openCapture() {
  const token = ++session.token;
  session.photos = [];
  document.body.style.setProperty('--ar', frameAspect(frame()).toFixed(4));
  setDots(-1);
  $('#countdown').textContent = '';
  capMsg('Fit everyone inside the frame');
  $('#cap-go').hidden = false;
  $('#cap-flip').hidden = false;
  $('#cam-error').hidden = true;
  show('cap');
  try {
    await startCamera();
  } catch (e) {
    if (token !== session.token) return;
    console.error(e);
    $('#cam-error').hidden = false;
    $('#cap-go').hidden = true;
  }
}

$('#cap-flip').onclick = async () => {
  prefs.facing = prefs.facing === 'user' ? 'environment' : 'user';
  savePrefs();
  try { await startCamera(); } catch (e) { console.error(e); }
};

$('#cap-x').onclick = () => { session.token++; stopCamera(); show('home'); };
$('#cap-go').onclick = () => runShots();
$('#cam-retry').onclick = () => openCapture();

async function countdown(n, check) {
  const el = $('#countdown');
  for (let s = n; s > 0; s--) {
    el.textContent = s;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    audio.beep(s === 1 ? 880 : 660);
    await sleep(1000);
    check();
  }
  el.textContent = '';
}

function flash() {
  const f = $('#flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
}

async function runShots() {
  const token = ++session.token;
  const check = () => { if (token !== session.token) throw new Cancelled(); };
  $('#cap-go').hidden = true;
  $('#cap-flip').hidden = true;
  const ar = frameAspect(frame());
  const [W, H] = ar < 1 ? [Math.round(PHOTO_LONG * ar), PHOTO_LONG] : [PHOTO_LONG, Math.round(PHOTO_LONG / ar)];
  const poses = posePlan();
  try {
    await waitVideo(check);
    for (let i = 0; i < SHOTS; i++) {
      setDots(i, i - 1);
      capMsg(`Photo ${i + 1} of ${SHOTS} · ${poses[i]}`);
      await sleep(i === 0 ? 1000 : 900);
      check();
      await countdown(prefs.delay, check);
      session.photos.push(grabFrame(W, H));
      flash();
      audio.shutter();
      tap();
      setDots(-1, i);
      capMsg(i === SHOTS - 1 ? 'All done!' : 'Nice! ✓');
      await sleep(700);
      check();
    }
    stopCamera();
    showReview();
  } catch (e) {
    if (e instanceof Cancelled) return;
    console.error(e);
    stopCamera();
    toast('Something went wrong with the camera. Please try again.');
    show('home');
  }
}

// ---------- review ----------
function showReview() {
  const c = $('#rv-canvas');
  renderFinal(c.getContext('2d'), session.photos);
  show('review');
}

$('#rv-photo').onclick = () => choose('photo');
$('#rv-gif').onclick = () => choose('gif');
$('#rv-retake').onclick = () => openCapture();

// ---------- result ----------
function clearResult() {
  if (session.url) URL.revokeObjectURL(session.url);
  session.url = null;
  session.blob = null;
}

async function choose(format) {
  const token = ++session.token;
  clearResult();
  session.format = format;
  const p0 = session.photos[0];
  $('#rs-slot').dataset.ar = format === 'gif' ? (p0.width / p0.height).toFixed(4) : (CW / CH).toFixed(4);
  $('#rs-img').removeAttribute('src');
  $('#rs-busy').hidden = format !== 'gif';
  $('#rs-bar').style.width = '0%';
  $('#rs-save').disabled = true;
  show('result');
  try {
    const blob = format === 'photo'
      ? await new Promise((res) => $('#rv-canvas').toBlob(res, 'image/jpeg', 0.92))
      : await buildGif((p) => { $('#rs-bar').style.width = Math.round(p * 100) + '%'; }, token);
    if (token !== session.token) return;
    session.blob = blob;
    session.url = URL.createObjectURL(blob);
    $('#rs-img').src = session.url;
    $('#rs-busy').hidden = true;
    $('#rs-save').disabled = false;
  } catch (e) {
    if (e instanceof Cancelled) return;
    console.error(e);
    toast('Could not make that. Try the other format.');
    show('review');
  }
}

/** Stop-motion GIF of the 4 photos, the same shape as the frame's photos. */
async function buildGif(onProgress, token) {
  const shots = session.photos;
  const k0 = Math.min(1, GIF_LONG / Math.max(shots[0].width, shots[0].height));
  const W = Math.round(shots[0].width * k0), H = Math.round(shots[0].height * k0);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const text = frameText();
  const gif = GIFEncoder();
  for (let k = 0; k < shots.length; k++) {
    if (token !== session.token) throw new Cancelled();
    ctx.drawImage(prepPhoto(frame(), shots[k]), 0, 0, W, H);
    drawGifLabel(ctx, W, H, text);
    const { data } = ctx.getImageData(0, 0, W, H);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), W, H, { palette, delay: GIF_STEP });
    onProgress((k + 1) / shots.length);
    await sleep(0);
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

function drawGifLabel(ctx, W, H, text) {
  if (!pro.active) { drawWatermark(ctx, W, H); return; }
  const u = Math.max(W, H) / 960;
  const pad = 22 * u;
  const markH = text.showLogo ? 22 * u : 0;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 10 * u;
  const y = H - pad - markH;
  if (text.title) {
    ctx.font = `700 ${Math.round(30 * u)}px -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    let t = text.title;
    while (ctx.measureText(t).width > W * 0.6 && t.length > 4) t = t.slice(0, -2).trimEnd() + '…';
    ctx.fillText(t, W - pad, y - (markH ? 6 * u : 0));
  }
  if (markH) drawWordmark(ctx, W - pad - (markH * 608 / 136) / 2, y, markH);
  ctx.restore();
}

$('#rs-save').onclick = async () => {
  if (!session.blob) return;
  const ext = session.format === 'gif' ? 'gif' : 'jpg';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  try {
    if (await shareBlob(session.blob, `pick-a-pic-${stamp}.${ext}`)) $('#rs-save').textContent = 'Saved ✓  Share again';
  } catch (e) {
    console.error(e);
    toast('Could not open the share menu. Please try again.');
  }
};
$('#rs-format').onclick = () => { session.token++; show('review'); };
$('#rs-done').onclick = async () => {
  session.token++;
  clearResult();
  $('#rs-save').textContent = 'Save / Share';
  show('home');
  renderHome();
  await maybeShowAd();
};

// ---------- start ----------
async function start() {
  $('#logo').innerHTML = lockupSVG('dark');
  const saved = await loadSaved(PREFS_KEY, {});
  Object.assign(prefs, saved, { colors: { ...(saved.colors || {}) } });
  if (!FRAMES.some((f) => f.id === prefs.frameId)) prefs.frameId = FREE_FRAMES[0];
  await loadPro();
  buildSwatches();
  buildStrip();
  renderHome();
  show('home');
  requestAnimationFrame(() => $('.strip-item.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  initChrome();
  initStore().finally(() => initAds());
}
start();
