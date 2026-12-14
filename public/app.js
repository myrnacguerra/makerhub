import { FRAMES, FRAME_COLORS, getFrame, frameAspect, frameColor, renderComposite, placeholderPhotos, prepPhoto, CW, CH } from './frames.js';
import { iconSVG, wordmarkSVG, lockupSVG, drawWordmark } from './logo.js';
import { GIFEncoder, quantize, applyPalette } from './vendor/gifenc.esm.js';
import qrcode from './vendor/qrcode.mjs';
import { addShot, listShots, countShots, deleteShot, deleteEventShots, buildZips, buildPhotoGroups, shotBlob, thumbBlob, slugify } from './gallery.js';

// ---------- constants ----------
const SHOTS = 4;
const PHOTO_LONG = 1200;                    // long side of each still photo
const GIF_LONG = 960;                       // long side of the GIF
const GIF_STEP = 400;                       // ms each photo shows in the stop-motion GIF
const PBKDF2_ITER = 150000;

// ---------- tiny helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const store = {
  get(k, d) { try { const v = localStorage.getItem('pap.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { localStorage.setItem('pap.' + k, JSON.stringify(v)); },
};

let events = store.get('events', []);
const settings = Object.assign(
  { delivery: 'airdrop', serverUrl: '', uploadKey: '', cameraId: '', mirror: true, sound: true, voice: true, camHint: 'auto', idleSeconds: 60 },
  store.get('settings', {}),
);
const saveEvents = () => store.set('events', events);
const saveSettings = () => store.set('settings', settings);

let toastTimer;
function toast(msg, ms = 2800) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

let current = 'lock';
let STEP_OF = { capture: 0, review: 1, approve: 2, deliver: 3 };
function buildSteps(withFrame) {
  const names = [...(withFrame ? ['Frame'] : []), 'Pose', 'Choose', 'Approve', 'Take home'];
  const ol = $('#steps ol');
  ol.innerHTML = '';
  names.forEach((n, i) => {
    const li = document.createElement('li');
    li.dataset.step = i;
    li.innerHTML = `<b>${i + 1}</b>`;
    li.append(n);
    ol.append(li);
  });
  const o = withFrame ? 1 : 0;
  STEP_OF = { ...(withFrame ? { pick: 0 } : {}), capture: o, review: o + 1, approve: o + 2, deliver: o + 3 };
}
function show(name) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 's-' + name));
  current = name;
  document.body.dataset.screen = name;
  booth.lastActivity = Date.now();
  const step = STEP_OF[name] ?? -1;
  $$('#steps li').forEach((li) => {
    const n = +li.dataset.step;
    li.classList.toggle('now', n === step);
    li.classList.toggle('done', n < step);
  });
}

// ---------- where is the camera? (for the "Look here" arrow) ----------
// iPad built-in front camera sits on the short edge, above the screen when
// held upright (home button at the bottom).
function cameraSide() {
  if (settings.camHint !== 'auto') return settings.camHint;
  let a = typeof window.orientation === 'number' ? window.orientation : (screen.orientation?.angle ?? 0);
  if (a === 270) a = -90;
  if (a === 90) return 'left';    // turned counter-clockwise: home button on the right
  if (a === -90) return 'right';  // turned clockwise: home button on the left
  if (a === 180) return 'bottom';
  return 'top';
}
const CAM_WORDS = { top: 'above the screen', bottom: 'below the screen', left: 'to the left of the screen', right: 'to the right of the screen', off: 'on the iPad' };
function updateCamHint() {
  const side = cameraSide();
  document.body.dataset.cam = side;
  $('#intro-cam-where').textContent = CAM_WORDS[side] || CAM_WORDS.top;
}
window.addEventListener('orientationchange', () => setTimeout(updateCamHint, 200));
window.addEventListener('resize', updateCamHint);

// ---------- voice guide ----------
const voice = {
  ok: 'speechSynthesis' in window,
  unlock() {
    // iOS only allows speech after a tap; speak a silent word on the first tap.
    if (!this.ok || this.unlocked) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
    this.unlocked = true;
  },
  say(text) {
    if (!this.ok || !settings.voice || !document.body.classList.contains('booth')) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 1.05;
    speechSynthesis.speak(u);
  },
  stop() { if (this.ok) speechSynthesis.cancel(); },
};

// ---------- guest sheets ----------
function confirmSheet({ title, text, yes, no }) {
  const sheet = $('#confirm-sheet');
  $('#cf-title').textContent = title;
  $('#cf-text').textContent = text;
  $('#cf-yes').textContent = yes;
  $('#cf-no').textContent = no;
  sheet.hidden = false;
  return new Promise((resolve) => {
    const done = (v) => { sheet.hidden = true; $('#cf-yes').onclick = $('#cf-no').onclick = null; resolve(v); };
    $('#cf-yes').onclick = () => done(true);
    $('#cf-no').onclick = () => done(false);
    sheet.dismiss = () => done(false);
  });
}
function closeSheets() {
  const cf = $('#confirm-sheet');
  if (!cf.hidden) cf.dismiss?.();
  $('#note-sheet').hidden = true;
  $('#idle-sheet').hidden = true;
}

function mountLogos() {
  $$('[data-logo]').forEach((el) => {
    const k = el.dataset.logo;
    el.innerHTML = k === 'icon' ? iconSVG()
      : k === 'word-white' ? wordmarkSVG('#fff')
        : k === 'lockup-dark' ? lockupSVG('dark') : lockupSVG('light');
  });
}

// ---------- sharing (AirDrop, Files, Mail…) ----------
/** Opens the iPad share sheet; falls back to a normal download. */
async function shareFile(file) {
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] });
      return true;
    }
  } catch (e) {
    if (e.name === 'AbortError') return false;
    console.error(e);
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}

async function shareFiles(files) {
  try {
    if (navigator.canShare?.({ files })) {
      await navigator.share({ files });
      return true;
    }
  } catch (e) {
    if (e.name === 'AbortError') return false;
    console.error(e);
  }
  for (const f of files) await shareFile(f);
  return true;
}

function fmtMB(bytes) {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.max(0.1, bytes / 1e6).toFixed(1) + ' MB';
}

function applyDelivery() {
  const airdrop = settings.delivery !== 'qr';
  document.body.classList.toggle('delivery-airdrop', airdrop);
  $('#intro-take').textContent = airdrop ? 'Then AirDrop it to your phone.' : 'Then scan a QR code to take it home.';
  $('#dl-share').textContent = airdrop ? 'AirDrop to my phone' : 'AirDrop / Share';
}

// ---------- admin password ----------
const b64 = {
  enc: (u8) => btoa(String.fromCharCode(...u8)),
  dec: (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)),
};

async function derive(pw, salt, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, key, 256);
  return b64.enc(new Uint8Array(bits));
}

async function setPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  store.set('admin', { salt: b64.enc(salt), iter: PBKDF2_ITER, hash: await derive(pw, salt, PBKDF2_ITER) });
}

const throttle = { fails: 0, until: 0 };
async function checkPassword(pw) {
  const rec = store.get('admin', null);
  if (!rec) return false;
  if (Date.now() < throttle.until) {
    throw new Error(`Too many tries. Wait ${Math.ceil((throttle.until - Date.now()) / 1000)} s.`);
  }
  const h = await derive(pw, b64.dec(rec.salt), rec.iter);
  let diff = h.length ^ rec.hash.length;
  for (let i = 0; i < Math.min(h.length, rec.hash.length); i++) diff |= h.charCodeAt(i) ^ rec.hash.charCodeAt(i);
  if (diff === 0) { throttle.fails = 0; return true; }
  throttle.fails++;
  if (throttle.fails >= 5) { throttle.until = Date.now() + 30000; throttle.fails = 0; }
  return false;
}

function showLock() {
  const setup = !store.get('admin', null);
  $('#lock-title').textContent = setup ? 'Create your admin password' : 'Admin access';
  $('#lock-sub').textContent = setup
    ? 'First time here. Choose a password only you know. You will need it to open the app and to leave the booth.'
    : 'Enter the admin password to continue.';
  $('#lock-pw2').hidden = !setup;
  $('#lock-pw2').required = setup;
  $('#lock-btn').textContent = setup ? 'Create password' : 'Unlock';
  $('#lock-pw').value = '';
  $('#lock-pw2').value = '';
  $('#lock-err').textContent = '';
  show('lock');
  setTimeout(() => $('#lock-pw').focus(), 60);
}

$('#lock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#lock-err');
  err.textContent = '';
  if (!window.crypto?.subtle) {
    err.textContent = 'Open the app over HTTPS to use the admin password.';
    return;
  }
  const pw = $('#lock-pw').value;
  const setup = !store.get('admin', null);
  if (setup) {
    if (pw.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
    if (pw !== $('#lock-pw2').value) { err.textContent = 'The passwords don’t match.'; return; }
    await setPassword(pw);
    toast('Admin password created');
    showAdmin();
    return;
  }
  try {
    if (await checkPassword(pw)) showAdmin();
    else { err.textContent = 'Wrong password.'; $('#lock-pw').select(); }
  } catch (ex) { err.textContent = ex.message; }
});

// ---------- admin: events ----------
function newEvent() {
  const d = new Date();
  return {
    id: uid(),
    name: '',
    title: 'Pick a Pic',
    subtitle: `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}.${d.getFullYear()}`,
    delay: 3,
    frameIds: ['noir'],
    frameColors: {}, // frame id -> '#RRGGBB'; missing = the frame's own colors
    showLogo: true,
    guestNote: false,
  };
}

/** An event's frame(s): 1 or 2 ids (older events stored a single frameId). */
function frameIdsOf(ev) {
  const ids = (ev.frameIds && ev.frameIds.length ? ev.frameIds : [ev.frameId || 'noir']).filter((id) => FRAMES.some((f) => f.id === id));
  return ids.length ? ids.slice(0, 2) : ['noir'];
}

/** The event's text plus the color chosen for this frame (if any). */
function withFrameColor(ev, frameId) {
  return { ...ev, color: ev.frameColors?.[frameId] || undefined };
}

function drawPreview(canvas, ev, frameId = frameIdsOf(ev)[0], photos = placeholderPhotos()) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / CW, 0, 0, canvas.height / CH, 0, 0);
  renderComposite(ctx, photos, getFrame(frameId), withFrameColor(ev, frameId));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function showAdmin() {
  const list = $('#event-list');
  list.innerHTML = '';
  if (!events.length) {
    list.innerHTML = '<div class="empty"><p><strong>No events yet</strong></p><p class="muted">Create an event to choose a frame and your custom text.</p></div>';
  }
  const activeId = store.get('activeEventId', null);
  for (const ev of events) {
    const card = document.createElement('article');
    card.className = 'event-card';
    const c = document.createElement('canvas');
    c.width = 240; c.height = 320;
    drawPreview(c, ev);
    card.innerHTML = `<div class="ev-body"><h3></h3><p class="muted"></p>
      <div class="tags"><span class="t-frame"></span><span class="t-delay"></span></div>
      <div class="ev-actions">
        <button class="btn btn-yellow" data-act="start">Start booth</button>
        <button class="btn btn-ghost" data-act="gallery">Gallery</button>
        <button class="btn btn-ghost" data-act="edit">Edit</button>
        <button class="btn btn-ghost danger" data-act="del">Delete</button>
      </div></div>`;
    card.prepend(c);
    $('h3', card).textContent = ev.name || ev.title || 'Untitled event';
    $('p', card).textContent = [ev.title, ev.subtitle].filter(Boolean).join(' · ') || '—';
    $('.t-frame', card).textContent = frameIdsOf(ev).map((id) => getFrame(id).name).join(' + ');
    $('.t-delay', card).textContent = `${ev.delay}s between shots`;
    const tGal = document.createElement('span');
    tGal.textContent = '… in gallery';
    $('.tags', card).append(tGal);
    countShots(ev.id).then((n) => { tGal.textContent = `${n} in gallery`; card.dataset.count = n; }).catch(() => tGal.remove());
    if (ev.id === activeId) {
      const s = document.createElement('span');
      s.className = 'active';
      s.textContent = 'Last used';
      $('.tags', card).prepend(s);
    }
    card.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'start') startBooth(ev);
      if (act === 'edit') openEditor(ev);
      if (act === 'gallery') openGallery(ev);
      if (act === 'del') {
        const n = +(card.dataset.count || 0);
        const msg = n
          ? `Delete “${ev.name || ev.title}” and its ${n} gallery photos? Download the gallery first if you need it.`
          : `Delete “${ev.name || ev.title}”?`;
        if (!confirm(msg)) return;
        events = events.filter((x) => x.id !== ev.id);
        saveEvents();
        deleteEventShots(ev.id).catch(console.error).finally(showAdmin);
      }
    });
    list.append(card);
  }
  show('admin');
}

$('#btn-new-event').onclick = () => openEditor(null);
$('#btn-lock').onclick = showLock;
$('#btn-settings').onclick = showSettings;

// ---------- admin: editor ----------
let draft = null;
let previewQueued = false;

function openEditor(ev) {
  draft = ev ? { ...ev, frameIds: frameIdsOf(ev), frameId: undefined, frameColors: { ...(ev.frameColors || {}) } } : newEvent();
  $('#ed-heading').textContent = ev ? 'Edit event' : 'New event';
  $('#ed-name').value = draft.name;
  $('#ed-title').value = draft.title;
  $('#ed-subtitle').value = draft.subtitle;
  $('#ed-logo').checked = draft.showLogo;
  $('#ed-note').checked = !!draft.guestNote;
  setDelayButtons();
  buildFramePicker();
  show('editor');
  $('#s-editor').scrollTop = 0;
  queuePreview();
}

function setDelayButtons() {
  $$('#ed-delay button').forEach((b) => b.classList.toggle('on', +b.dataset.v === draft.delay));
}

function buildFramePicker() {
  const wrap = $('#ed-frames');
  wrap.innerHTML = '';
  for (const f of FRAMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'frame-opt';
    b.dataset.id = f.id;
    const c = document.createElement('canvas');
    c.width = 180; c.height = 240;
    const label = document.createElement('span');
    label.textContent = f.name;
    const badge = document.createElement('i');
    badge.className = 'pick-badge';
    b.append(c, label, badge);
    b.onclick = () => {
      const ids = draft.frameIds;
      const at = ids.indexOf(f.id);
      if (at >= 0) { if (ids.length > 1) draft.frameIds = ids.filter((x) => x !== f.id); }
      else if (ids.length < 2) ids.push(f.id);
      else ids[1] = f.id;
      queuePreview();
    };
    wrap.append(b);
  }
}

// ---------- frame colors (one row per selected frame) ----------
function renderColorRows() {
  const wrap = $('#ed-colors');
  const ids = draft.frameIds;
  // rebuild only when the selected frames change; otherwise just update the rings
  if (wrap.dataset.ids !== ids.join(',')) {
    wrap.dataset.ids = ids.join(',');
    wrap.innerHTML = '';
    ids.forEach((id, n) => {
      const f = getFrame(id);
      const row = document.createElement('div');
      row.className = 'color-row';
      row.dataset.id = id;
      row.innerHTML = `<p class="color-label">${ids.length > 1 ? `Frame ${n + 1} · ` : ''}<b></b> · <span class="color-name"></span></p><div class="swatches"></div>`;
      $('b', row).textContent = f.name;
      const sw = $('.swatches', row);
      const add = (hex, label, cls = '') => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `swatch ${cls}`.trim();
        b.dataset.hex = hex;
        b.title = label;
        b.setAttribute('aria-label', `${f.name}: ${label}`);
        if (hex) b.style.setProperty('--c', hex);
        b.onclick = () => setFrameColor(id, hex || null);
        sw.append(b);
      };
      add('', 'Original colors', 'original');
      FRAME_COLORS.forEach(([hex, name]) => add(hex, name));
      const custom = document.createElement('label');
      custom.className = 'swatch custom';
      custom.title = 'Any color';
      custom.innerHTML = '<input type="color" aria-label="Any color">';
      $('input', custom).addEventListener('input', (e) => setFrameColor(id, e.target.value));
      sw.append(custom);
      wrap.append(row);
    });
  }
  $$('#ed-colors .color-row').forEach((row) => {
    const f = getFrame(row.dataset.id);
    const chosen = draft.frameColors[f.id] || null;
    const known = FRAME_COLORS.some(([hex]) => hex === chosen);
    $$('.swatch', row).forEach((b) => {
      b.classList.toggle('on', b.classList.contains('custom') ? !!chosen && !known : (b.dataset.hex || null) === chosen);
    });
    $('.swatch.original', row).style.setProperty('--c', frameColor(f));
    $('.swatch.custom', row).style.setProperty('--c', chosen && !known ? chosen : 'transparent');
    $('.swatch.custom input', row).value = (chosen || frameColor(f)).toLowerCase();
    $('.color-name', row).textContent = chosen ? (FRAME_COLORS.find(([hex]) => hex === chosen)?.[1] || 'Custom color') : 'Original colors';
  });
}

function setFrameColor(id, hex) {
  hex = hex ? hex.toUpperCase() : null;
  if (hex && hex === frameColor(getFrame(id)).toUpperCase()) hex = null; // same as the original
  if (hex) draft.frameColors[id] = hex; else delete draft.frameColors[id];
  queuePreview();
}

function queuePreview() {
  if (previewQueued) return;
  previewQueued = true;
  requestAnimationFrame(() => {
    previewQueued = false;
    const ids = draft.frameIds;
    const sample = { ...draft, note: draft.guestNote ? 'Guest message here' : '' };
    drawPreview($('#ed-canvas'), sample, ids[0]);
    $('#ed-canvas2').hidden = ids.length < 2;
    if (ids[1]) drawPreview($('#ed-canvas2'), sample, ids[1]);
    $$('#ed-frames .frame-opt').forEach((b) => {
      const at = ids.indexOf(b.dataset.id);
      b.classList.toggle('on', at >= 0);
      $('.pick-badge', b).textContent = at + 1;
      drawPreview($('canvas', b), draft, b.dataset.id);
    });
    renderColorRows();
    $('#ed-frame-name').textContent = ids.length > 1
      ? `Guests choose: ${getFrame(ids[0]).name} or ${getFrame(ids[1]).name}. Tap a selected frame to remove it.`
      : `Selected: ${getFrame(ids[0]).name}. Tap another frame to offer guests a second choice.`;
  });
}

for (const [id, key] of [['#ed-name', 'name'], ['#ed-title', 'title'], ['#ed-subtitle', 'subtitle']]) {
  $(id).addEventListener('input', (e) => { draft[key] = e.target.value; if (key !== 'name') queuePreview(); });
}
$('#ed-logo').addEventListener('change', (e) => { draft.showLogo = e.target.checked; queuePreview(); });
$('#ed-note').addEventListener('change', (e) => { draft.guestNote = e.target.checked; queuePreview(); });
$('#ed-delay').addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.v;
  if (v) { draft.delay = +v; setDelayButtons(); }
});

function saveDraft() {
  draft.name = draft.name.trim();
  draft.title = draft.title.trim();
  draft.subtitle = draft.subtitle.trim();
  const i = events.findIndex((x) => x.id === draft.id);
  if (i >= 0) events[i] = { ...draft }; else events.unshift({ ...draft });
  saveEvents();
  return events.find((x) => x.id === draft.id);
}

$('#ed-save').onclick = () => { saveDraft(); toast('Event saved'); showAdmin(); };
$('#ed-back').onclick = showAdmin;
$('#ed-start').onclick = () => startBooth(saveDraft());

// ---------- admin: settings ----------
async function showSettings() {
  $('#st-server').value = settings.serverUrl;
  $('#st-key').value = settings.uploadKey;
  $('#st-mirror').checked = settings.mirror;
  $('#st-sound').checked = settings.sound;
  $('#st-voice').checked = settings.voice;
  $('#st-camhint').value = settings.camHint;
  $('#st-idle').value = settings.idleSeconds;
  $('#st-test-out').textContent = '';
  $$('input[name="st-delivery"]').forEach((r) => { r.checked = r.value === settings.delivery; });
  $('#st-qr-fields').hidden = settings.delivery !== 'qr';
  $('#st-pw-msg').textContent = '';
  show('settings');
  await listCameras();
}

async function listCameras() {
  const sel = $('#st-camera');
  try {
    let devices = await navigator.mediaDevices.enumerateDevices();
    // Labels are only visible after camera permission was granted once.
    if (devices.some((d) => d.kind === 'videoinput' && !d.label)) {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      s.getTracks().forEach((t) => t.stop());
      devices = await navigator.mediaDevices.enumerateDevices();
    }
    sel.innerHTML = '<option value="">Front camera (default)</option>';
    devices.filter((d) => d.kind === 'videoinput').forEach((d, i) => {
      const o = document.createElement('option');
      o.value = d.deviceId;
      o.textContent = d.label || `Camera ${i + 1}`;
      sel.append(o);
    });
    sel.value = settings.cameraId;
    if (sel.value !== settings.cameraId) sel.value = '';
  } catch { /* camera unavailable: keep default option */ }
}

$('#st-back').onclick = showAdmin;
$$('input[name="st-delivery"]').forEach((r) => r.addEventListener('change', () => {
  settings.delivery = r.value;
  saveSettings();
  $('#st-qr-fields').hidden = settings.delivery !== 'qr';
  applyDelivery();
}));
$('#st-server').addEventListener('change', (e) => { settings.serverUrl = e.target.value.trim().replace(/\/+$/, ''); saveSettings(); });
$('#st-key').addEventListener('change', (e) => { settings.uploadKey = e.target.value.trim(); saveSettings(); });
$('#st-camera').addEventListener('change', (e) => { settings.cameraId = e.target.value; saveSettings(); });
$('#st-mirror').addEventListener('change', (e) => { settings.mirror = e.target.checked; saveSettings(); });
$('#st-sound').addEventListener('change', (e) => { settings.sound = e.target.checked; saveSettings(); });
$('#st-voice').addEventListener('change', (e) => { settings.voice = e.target.checked; saveSettings(); });
$('#st-camhint').addEventListener('change', (e) => { settings.camHint = e.target.value; saveSettings(); updateCamHint(); });
$('#st-idle').addEventListener('change', (e) => {
  settings.idleSeconds = Math.min(600, Math.max(20, +e.target.value || 60));
  e.target.value = settings.idleSeconds;
  saveSettings();
});

$('#st-test').onclick = async () => {
  const out = $('#st-test-out');
  out.className = 'muted';
  out.textContent = 'Testing…';
  try {
    const r = await fetch(serverBase() + '/api/health', { headers: keyHeader(), cache: 'no-store' });
    const j = await r.json();
    if (!j.ok) throw new Error();
    if (j.keyRequired && !j.keyValid) { out.className = 'err'; out.textContent = 'Connected, but the upload key is wrong.'; return; }
    out.className = 'ok';
    out.textContent = '✓ Connected. QR codes will work.';
  } catch {
    out.className = 'err';
    out.textContent = 'Could not reach the server.';
  }
};

$('#st-pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#st-pw-msg');
  msg.className = 'err';
  const cur = $('#st-pw-cur').value, n1 = $('#st-pw-new').value, n2 = $('#st-pw-new2').value;
  try {
    if (!(await checkPassword(cur))) { msg.textContent = 'Current password is wrong.'; return; }
  } catch (ex) { msg.textContent = ex.message; return; }
  if (n1.length < 6) { msg.textContent = 'Use at least 6 characters.'; return; }
  if (n1 !== n2) { msg.textContent = 'The new passwords don’t match.'; return; }
  await setPassword(n1);
  e.target.reset();
  msg.className = 'ok';
  msg.textContent = '✓ Password changed.';
});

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
    if (!c || !settings.sound) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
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
    if (!c || !settings.sound) return;
    const len = Math.floor(c.sampleRate * 0.14);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = c.createBufferSource();
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2400;
    const g = c.createGain();
    g.gain.value = 0.7;
    src.buffer = buf;
    src.connect(f).connect(g).connect(c.destination);
    src.start();
  },
};

// ---------- booth ----------
class Cancelled extends Error {}

const booth = {
  ev: null, stream: null, wakeLock: null, token: 0,
  frame: null, note: '',
  photos: [], format: null, blob: null, objUrl: null,
  lastActivity: Date.now(),
};

async function startCamera() {
  stopCamera();
  const base = { width: { ideal: 1920 }, height: { ideal: 1440 } };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: settings.cameraId ? { ...base, deviceId: { exact: settings.cameraId } } : { ...base, facingMode: 'user' },
    });
  } catch (e) {
    if (!settings.cameraId) throw e;
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...base, facingMode: 'user' } });
  }
  booth.stream = stream;
  for (const v of [$('#cam'), $('#att-video')]) {
    v.srcObject = stream;
    v.play().catch(() => {});
  }
}

function stopCamera() {
  booth.stream?.getTracks().forEach((t) => t.stop());
  booth.stream = null;
  for (const v of [$('#cam'), $('#att-video')]) v.srcObject = null;
}

async function requestWakeLock() {
  try {
    booth.wakeLock = await navigator.wakeLock?.request('screen');
  } catch { /* not supported */ }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.classList.contains('booth')) {
    requestWakeLock();
    if (!booth.stream || booth.stream.getVideoTracks().every((t) => t.readyState === 'ended')) startCamera().catch(() => {});
  }
});

async function startBooth(ev) {
  if (!ev) return;
  booth.ev = ev;
  store.set('activeEventId', ev.id);
  navigator.storage?.persist?.().catch(() => {});
  try {
    await startCamera();
  } catch (e) {
    toast('Camera not available. Allow camera access for this app and try again.', 5000);
    return;
  }
  document.body.classList.add('booth');
  document.body.classList.toggle('mirror', settings.mirror);
  buildSteps(frameIdsOf(ev).length > 1);
  setFrame(getFrame(frameIdsOf(ev)[0]));
  updateCamHint();
  requestWakeLock();
  const el = document.documentElement;
  try { (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {}); } catch { /* ignore */ }
  showAttract();
}

function exitBooth() {
  booth.token++;
  voice.stop();
  closeSheets();
  stopCamera();
  booth.wakeLock?.release?.().catch(() => {});
  booth.wakeLock = null;
  document.body.classList.remove('booth', 'mirror');
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* ignore */ }
  clearResult();
  showAdmin();
}

function showAttract() {
  booth.token++;
  voice.stop();
  closeSheets();
  clearResult();
  const ev = booth.ev;
  $('#att-title').textContent = ev.title || '';
  $('#att-sub').textContent = ev.subtitle || '';
  $('#att-delay').textContent = ev.delay;
  show('attract');
}

function clearResult() {
  if (booth.objUrl) URL.revokeObjectURL(booth.objUrl);
  booth.objUrl = null;
  booth.blob = null;
  booth.format = null;
  booth.note = '';
  booth.photos = [];
}

// The whole start screen is one big button.
$('#s-attract').addEventListener('click', () => {
  if (current !== 'attract') return;
  audio.unlock();
  voice.unlock();
  const ids = frameIdsOf(booth.ev);
  if (ids.length > 1) openPick(ids);
  else { setFrame(getFrame(ids[0])); openIntro(); }
});

/** The chosen frame decides the shape of the photos (camera preview matches it). */
function setFrame(frame) {
  booth.frame = frame;
  document.body.style.setProperty('--ar', frameAspect(frame).toFixed(4));
}

/** The text drawn on this guest's picture: the event text + their message. */
function guestEv() {
  return { ...withFrameColor(booth.ev, booth.frame.id), note: booth.ev.guestNote ? booth.note : '' };
}

function openPick(ids) {
  booth.token++;
  clearResult();
  $$('#s-pick .pick-card').forEach((card, i) => {
    const f = getFrame(ids[i]);
    drawPreview($('canvas', card), booth.ev, f.id);
    $('span', card).textContent = f.name;
    card.onclick = () => { setFrame(f); openIntro(); };
  });
  show('pick');
  voice.say('Pick your favorite frame.');
}
$('#pick-cancel').onclick = () => showAttract();

function resetShots() {
  $$('#shots .shot').forEach((s, i) => {
    s.className = 'shot';
    s.innerHTML = `<span>${i + 1}</span>`;
  });
}

function markShot(i) {
  $$('#shots .shot').forEach((s, k) => s.classList.toggle('now', k === i));
}

function setShotThumb(i, photo) {
  const s = $$('#shots .shot')[i];
  const c = document.createElement('canvas');
  c.width = 200; c.height = Math.round(200 * photo.height / photo.width);
  c.getContext('2d').drawImage(photo, 0, 0, c.width, c.height);
  s.classList.remove('now');
  s.classList.add('done');
  s.innerHTML = '';
  s.append(c);
}

function capMsg(label, prompt, nice = false) {
  const el = $('#cap-msg');
  el.innerHTML = '';
  if (label) {
    const l = document.createElement('div');
    l.className = 'cap-label';
    l.textContent = label;
    el.append(l);
  }
  if (prompt) {
    const p = document.createElement('div');
    p.className = 'cap-prompt' + (nice ? ' nice' : '');
    p.textContent = prompt;
    el.append(p);
  }
}

// A different pose idea for every photo keeps groups moving.
const POSES = ['Silly faces!', 'Strike a pose!', 'Look surprised!', 'Group hug!', 'Point at the camera!', 'Blow a kiss!', 'Show your best dance move!', 'Peace signs!', 'Act cool!', 'Big laugh!'];
function posePlan() {
  const middle = [...POSES].sort(() => Math.random() - 0.5).slice(0, SHOTS - 2);
  return ['Big smile!', ...middle, 'Go wild!'];
}
const NUM_WORDS = ['one', 'two', 'three', 'four'];

async function waitVideo(check) {
  const v = $('#cam');
  for (let i = 0; i < 100 && !v.videoWidth; i++) { check(); await sleep(50); }
  if (!v.videoWidth) throw new Error('Camera is not ready');
}

async function countdown(n, check) {
  const el = $('#countdown');
  for (let s = n; s > 0; s--) {
    check();
    el.textContent = s;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    audio.beep(s === 1 ? 880 : 660);
    await sleep(1000);
  }
  el.textContent = '';
  check();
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
  if (settings.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, w, h);
  return c;
}

function flash() {
  const f = $('#flash');
  f.classList.remove('go');
  void f.offsetWidth;
  f.classList.add('go');
}

// Step 1 for every new guest: live camera with a framing guide and a short
// "how it works", then "I'm ready!".
function openIntro() {
  booth.token++;
  clearResult();
  resetShots();
  capMsg('');
  $('#countdown').textContent = '';
  $('#intro-delay').textContent = booth.ev.delay || 3;
  updateCamHint();
  $('#cap-layout').classList.add('intro-mode');
  show('capture');
  voice.say('Welcome! Get everyone inside the yellow frame, then tap I’m ready.');
}

$('#intro-go').onclick = () => runShots();
$('#intro-cancel').onclick = () => showAttract();

async function runShots() {
  const token = ++booth.token;
  const check = () => { if (token !== booth.token) throw new Cancelled(); };
  clearResult();
  resetShots();
  capMsg('');
  $('#countdown').textContent = '';
  $('#cap-layout').classList.remove('intro-mode');
  show('capture');
  const delay = booth.ev.delay || 3;
  const poses = posePlan();
  const ar = frameAspect(booth.frame);
  const size = (long) => (ar < 1 ? [Math.round(long * ar), long] : [long, Math.round(long / ar)]);
  const [PHOTO_W, PHOTO_H] = size(PHOTO_LONG);
  try {
    await waitVideo(check);
    for (let i = 0; i < SHOTS; i++) {
      markShot(i);
      const label = `Photo ${i + 1} of ${SHOTS}`;
      capMsg(label, poses[i]);
      voice.say(`Photo ${NUM_WORDS[i]}. ${poses[i]}`);
      await sleep(i === 0 ? 1600 : 1300);
      check();
      await countdown(delay, check);
      const photo = grabFrame(PHOTO_W, PHOTO_H);
      flash();
      audio.shutter();
      booth.photos.push(photo);
      setShotThumb(i, photo);
      capMsg(label, i === SHOTS - 1 ? 'All done!' : 'Nice! ✓', true);
      await sleep(700);
      check();
    }
    showReview();
  } catch (e) {
    if (e instanceof Cancelled) return;
    console.error(e);
    toast('Oops, something went wrong. Please try again.');
    showAttract();
  }
}

function updateNoteButton() {
  const b = $('#rv-note');
  b.hidden = !booth.ev.guestNote;
  b.textContent = booth.note ? '✎ Change your message' : '✎ Add your message';
}

$('#rv-note').onclick = () => {
  $('#note-input').value = booth.note;
  $('#note-sheet').hidden = false;
  setTimeout(() => $('#note-input').focus(), 60);
};
function setNote(text) {
  booth.note = text.trim().slice(0, 32);
  $('#note-sheet').hidden = true;
  $('#note-input').blur();
  renderComposite($('#rv-canvas').getContext('2d'), booth.photos, booth.frame, guestEv());
  updateNoteButton();
}
$('#note-form').addEventListener('submit', (e) => { e.preventDefault(); setNote($('#note-input').value); });
$('#note-clear').onclick = () => setNote('');

async function askRetake() {
  const yes = await confirmSheet({
    title: 'Retake all 4 photos?',
    text: 'These photos will be deleted and we’ll start a new countdown.',
    yes: 'Yes, retake', no: 'Keep these',
  });
  if (yes) runShots();
}

// ---------- review / choose ----------
function showReview() {
  const c = $('#rv-canvas');
  renderComposite(c.getContext('2d'), booth.photos, booth.frame, guestEv());
  updateNoteButton();
  show('review');
  voice.say('Looking good! Do you want a photo, or a GIF? Tap one.');
}

$('#rv-retake').onclick = askRetake;
$('#ap-retake').onclick = askRetake;
$('#ap-back').onclick = () => { booth.token++; show('review'); };
$('#rv-photo').onclick = () => choose('photo');
$('#rv-gif').onclick = () => choose('gif');

async function choose(format) {
  const token = ++booth.token;
  if (booth.objUrl) URL.revokeObjectURL(booth.objUrl);
  booth.objUrl = null;
  booth.blob = null;
  booth.format = format;
  const img = $('#ap-img');
  img.removeAttribute('src');
  $('#ap-ok').disabled = true;
  $('#ap-busy').hidden = format !== 'gif';
  $('#ap-bar').style.width = '0%';
  const p0 = booth.photos[0];
  $('#s-approve .out-wrap').style.setProperty('--oar', format === 'gif' && p0 ? (p0.width / p0.height).toFixed(4) : '0.75');
  $('#ap-lead').textContent = format === 'gif'
    ? `Here’s your GIF. Tap Approve ${settings.delivery === 'qr' ? 'to get your QR code' : 'to send it to your phone'}.`
    : `Here’s your photo. Tap Approve ${settings.delivery === 'qr' ? 'to get your QR code' : 'to send it to your phone'}.`;
  show('approve');
  try {
    const blob = format === 'photo'
      ? await new Promise((res) => $('#rv-canvas').toBlob(res, 'image/jpeg', 0.92))
      : await buildStopMotion((p) => { $('#ap-bar').style.width = Math.round(p * 100) + '%'; }, token);
    if (token !== booth.token) return;
    booth.blob = blob;
    booth.objUrl = URL.createObjectURL(blob);
    img.src = booth.objUrl;
    $('#ap-busy').hidden = true;
    $('#ap-ok').disabled = false;
    voice.say('Love it? Tap approve. Or go back to change it.');
  } catch (e) {
    if (e instanceof Cancelled) return;
    console.error(e);
    toast('Could not create that. Try the other format.');
    show('review');
  }
}

/**
 * Stop-motion GIF: the 4 photos, one after another with quick cuts, looping
 * forever. Same shape as the photos in the frame: wide photo boxes give a
 * wide GIF, tall ones a tall GIF. The event name and logo
 * sit small in a corner.
 */
async function buildStopMotion(onProgress, token) {
  const frame = booth.frame;
  const ev = guestEv();
  const shots = booth.photos;
  const k0 = Math.min(1, GIF_LONG / Math.max(shots[0].width, shots[0].height));
  const W = Math.round(shots[0].width * k0), H = Math.round(shots[0].height * k0);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const gif = GIFEncoder();
  for (let k = 0; k < shots.length; k++) {
    if (token !== booth.token) throw new Cancelled();
    ctx.drawImage(prepPhoto(frame, shots[k]), 0, 0, W, H);
    drawGifLabel(ctx, W, H, ev);
    const { data } = ctx.getImageData(0, 0, W, H);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), W, H, { palette, delay: GIF_STEP });
    onProgress((k + 1) / shots.length);
    await sleep(0);
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

function drawGifLabel(ctx, W, H, ev) {
  const u = Math.max(W, H) / 960;
  const pad = 22 * u;
  const name = (ev.note || ev.title || '').trim();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 10 * u;
  const markH = 22 * u;
  let y = H - pad - markH;
  if (name) {
    ctx.font = `700 ${Math.round(30 * u)}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    let text = name;
    while (ctx.measureText(text).width > W * 0.6 && text.length > 4) text = text.slice(0, -2).trimEnd() + '…';
    ctx.fillText(text, W - pad, y - 6 * u);
  }
  // wordmark, right-aligned under the name
  const wordW = markH * (608 / 136);
  drawWordmark(ctx, W - pad - wordW / 2, y, markH);
  ctx.restore();
}

// ---------- deliver ----------
function serverBase() {
  return (settings.serverUrl || location.origin).replace(/\/+$/, '');
}

function keyHeader() {
  return settings.uploadKey ? { 'X-Upload-Key': settings.uploadKey } : {};
}

async function uploadBlob(blob) {
  const r = await fetch(serverBase() + '/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': blob.type, ...keyHeader() },
    body: blob,
  });
  if (!r.ok) throw new Error('Upload failed: ' + r.status);
  return r.json();
}

function drawQR(canvas, text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const cell = Math.floor(size / (n + 2));
  const off = Math.floor((size - cell * n) / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0B0B0B';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(off + c * cell, off + r * cell, cell, cell);
  }
}

function saveToGallery() {
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 240; thumbCanvas.height = 320;
  thumbCanvas.getContext('2d').drawImage($('#rv-canvas'), 0, 0, 240, 320);
  const data = { eventId: booth.ev.id, blob: booth.blob, format: booth.format };
  thumbCanvas.toBlob((thumb) => {
    addShot({ ...data, thumb }).catch((e) => {
      console.error('Gallery save failed', e);
      store.set('gallerySaveError', Date.now());
    });
  }, 'image/jpeg', 0.75);
}

$('#ap-ok').onclick = async () => {
  if (!booth.blob) return;
  const token = ++booth.token;
  saveToGallery();
  $('#dl-img').src = booth.objUrl;
  if (settings.delivery !== 'qr') {
    show('deliver');
    voice.say('Tap AirDrop to my phone, then choose your phone.');
    return;
  }
  const qr = $('#dl-qr');
  qr.getContext('2d').clearRect(0, 0, qr.width, qr.height);
  const status = $('#dl-qr-status');
  status.textContent = 'Creating your QR code…';
  show('deliver');
  try {
    const { url } = await uploadBlob(booth.blob);
    if (token !== booth.token) return;
    drawQR(qr, url);
    status.textContent = '';
    voice.say('Scan the code with your phone camera to take it home. Or tap AirDrop.');
  } catch (e) {
    console.error(e);
    if (token !== booth.token) return;
    status.textContent = 'QR code isn’t available right now. Use AirDrop / Share instead.';
    voice.say('Tap AirDrop to send it to your phone.');
  }
};

$('#dl-share').onclick = async () => {
  if (!booth.blob) return;
  const ext = booth.format === 'gif' ? 'gif' : 'jpg';
  const file = new File([booth.blob], `pick-a-pic-${slugify(booth.ev.title)}.${ext}`, { type: booth.blob.type });
  booth.sharing = true;
  try {
    await shareFile(file);
  } finally {
    booth.sharing = false;
    booth.lastActivity = Date.now();
  }
};

$('#dl-done').onclick = showAttract;

// ---------- idle timeout ----------
['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { booth.lastActivity = Date.now(); }, true));
const WARN_MS = 10000;
setInterval(() => {
  const sheet = $('#idle-sheet');
  const guestWaiting = ['pick', 'review', 'approve', 'deliver'].includes(current)
    || (current === 'capture' && $('#cap-layout').classList.contains('intro-mode'));
  if (booth.sharing) booth.lastActivity = Date.now();
  if (!document.body.classList.contains('booth') || !guestWaiting || $('#pw-dialog').open) {
    sheet.hidden = true;
    return;
  }
  const left = settings.idleSeconds * 1000 - (Date.now() - booth.lastActivity);
  if (left <= 0) { showAttract(); return; }
  if (left <= WARN_MS) {
    $('#idle-secs').textContent = Math.ceil(left / 1000);
    sheet.hidden = false;
  } else {
    sheet.hidden = true;
  }
}, 250);
$('#idle-stay').onclick = () => { booth.lastActivity = Date.now(); $('#idle-sheet').hidden = true; };

// ---------- hidden exit: hold top-left corner for 2 s ----------
const hot = $('#exit-hot');
let holdTimer = null;
const endHold = () => { clearTimeout(holdTimer); holdTimer = null; hot.classList.remove('holding'); };
hot.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  hot.classList.add('holding');
  holdTimer = setTimeout(() => { endHold(); openExitDialog(); }, 2000);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => hot.addEventListener(t, endHold));

function openExitDialog() {
  const d = $('#pw-dialog');
  $('#pw-input').value = '';
  $('#pw-err').textContent = '';
  d.showModal();
  setTimeout(() => $('#pw-input').focus(), 60);
}

$('#pw-cancel').onclick = () => $('#pw-dialog').close();
$('#pw-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    if (await checkPassword($('#pw-input').value)) {
      $('#pw-dialog').close();
      exitBooth();
    } else {
      $('#pw-err').textContent = 'Wrong password.';
    }
  } catch (ex) { $('#pw-err').textContent = ex.message; }
});

// ---------- start ----------
// ---------- admin: event gallery ----------
let gallery = { ev: null, shots: [], urls: [], viewing: null };

function releaseGalleryUrls() {
  gallery.urls.forEach((u) => URL.revokeObjectURL(u));
  gallery.urls = [];
}

async function openGallery(ev) {
  gallery.ev = ev;
  $('#gl-title').textContent = ev.name || ev.title || 'Gallery';
  $('#gl-parts').innerHTML = '';
  show('gallery');
  await renderGallery();
}

async function renderGallery() {
  releaseGalleryUrls();
  const grid = $('#gl-grid');
  grid.innerHTML = '';
  let shots = [];
  try { shots = await listShots(gallery.ev.id); } catch (e) { console.error(e); }
  gallery.shots = shots;
  const photos = shots.filter((s) => s.format !== 'gif').length;
  const total = shots.reduce((n, s) => n + s.size, 0);
  $('#gl-count').textContent = `${shots.length} saved · ${photos} photo${photos === 1 ? '' : 's'}, ${shots.length - photos} GIF${shots.length - photos === 1 ? '' : 's'}`;
  $('#gl-storage').textContent = shots.length ? `${fmtMB(total)} on this iPad` : '';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.quota) $('#gl-storage').textContent += `${shots.length ? ' · ' : ''}${fmtMB(est.quota - est.usage)} free for the app`;
  } catch { /* ignore */ }
  $('#gl-zip').disabled = !shots.length;
  $('#gl-photos').disabled = !shots.length;
  $('#gl-clear').disabled = !shots.length;
  if (store.get('gallerySaveError', 0)) {
    toast('A photo could not be saved to the gallery (iPad storage may be full).', 5000);
    store.set('gallerySaveError', 0);
  }
  if (!shots.length) {
    grid.innerHTML = '<div class="gl-empty">No photos yet. Approved photos and GIFs from this event will appear here.</div>';
    return;
  }
  shots.forEach((s) => {
    const b = document.createElement('button');
    b.className = 'gl-item';
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    const url = URL.createObjectURL(thumbBlob(s));
    gallery.urls.push(url);
    img.src = url;
    b.append(img);
    if (s.format === 'gif') {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'GIF';
      b.append(badge);
    }
    const t = document.createElement('time');
    t.textContent = new Date(s.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    b.append(t);
    b.onclick = () => openViewer(s);
    grid.append(b);
  });
}

// Building is separate from sharing: iPad only opens the share sheet right
// after a tap, so the files are prepared first, then each part gets a button.
function badNote(box, bad) {
  if (!bad) return;
  const p = document.createElement('p');
  p.className = 'gl-warn';
  p.textContent = `${bad} picture${bad === 1 ? ' was' : 's were'} damaged on this iPad and left out.`;
  box.append(p);
}

function shareRow(box, labelText, buttonText, share) {
  const row = document.createElement('div');
  row.className = 'gl-part';
  const label = document.createElement('span');
  label.textContent = labelText;
  const btn = document.createElement('button');
  btn.className = 'btn btn-yellow';
  btn.textContent = buttonText;
  btn.onclick = async () => { if (await share()) btn.textContent = 'Shared ✓  Again'; };
  row.append(label, btn);
  box.append(row);
}

async function preparing(btn, work) {
  const box = $('#gl-parts');
  box.innerHTML = '';
  const text = btn.textContent;
  $('#gl-zip').disabled = $('#gl-photos').disabled = true;
  btn.textContent = 'Preparing…';
  try {
    await work(box, (f) => { btn.textContent = `Preparing… ${Math.round(f * 100)}%`; });
  } catch (e) {
    console.error(e);
    box.innerHTML = '<p class="gl-warn">Could not prepare the files. Close other apps and try again.</p>';
  } finally {
    btn.textContent = text;
    $('#gl-zip').disabled = $('#gl-photos').disabled = !gallery.shots.length;
  }
}

$('#gl-zip').onclick = () => preparing($('#gl-zip'), async (box, progress) => {
  const { zips, bad } = await buildZips(gallery.shots, gallery.ev.name || gallery.ev.title, undefined, progress);
  badNote(box, bad);
  zips.forEach((z, i) => shareRow(box,
    `${zips.length > 1 ? `Part ${i + 1} of ${zips.length} · ` : ''}${z.count} files · ${fmtMB(z.size)}`,
    'AirDrop / Save', () => shareFile(z.file)));
  const tip = document.createElement('p');
  tip.className = 'muted';
  tip.textContent = 'Tip: choose AirDrop to send it to your Mac or iPhone, or “Save to Files” to keep it on this iPad or in iCloud/Google Drive.';
  box.append(tip);
});

$('#gl-photos').onclick = () => preparing($('#gl-photos'), async (box) => {
  const { groups, bad } = await buildPhotoGroups(gallery.shots, gallery.ev.name || gallery.ev.title);
  badNote(box, bad);
  let n = 0;
  groups.forEach((g, i) => {
    const from = n + 1; n += g.length;
    shareRow(box, `${groups.length > 1 ? `Group ${i + 1} of ${groups.length} · ` : ''}pictures ${from}–${n}`,
      'AirDrop / Save', () => shareFiles(g));
  });
  const tip = document.createElement('p');
  tip.className = 'muted';
  tip.textContent = 'No unzipping needed. AirDrop sends them straight to the Photos app on an iPhone (or Downloads on a Mac), and “Save Images” puts them in this iPad’s Photos.';
  box.append(tip);
});

$('#gl-clear').onclick = async () => {
  const n = gallery.shots.length;
  if (!confirm(`Delete all ${n} photos and GIFs of this event from the iPad? Download the zip first. This can’t be undone.`)) return;
  await deleteEventShots(gallery.ev.id);
  $('#gl-parts').innerHTML = '';
  toast('Gallery deleted');
  renderGallery();
};

$('#gl-back').onclick = () => { releaseGalleryUrls(); showAdmin(); };

function openViewer(shot) {
  gallery.viewing = shot;
  const url = URL.createObjectURL(shotBlob(shot));
  $('#vw-img').src = url;
  $('#viewer').hidden = false;
}
function closeViewer() {
  const img = $('#vw-img');
  if (img.src) URL.revokeObjectURL(img.src);
  img.removeAttribute('src');
  $('#viewer').hidden = true;
  gallery.viewing = null;
}
$('#vw-close').onclick = closeViewer;
$('#vw-share').onclick = () => {
  const s = gallery.viewing;
  if (!s) return;
  const ext = s.format === 'gif' ? 'gif' : 'jpg';
  shareFile(new File([shotBlob(s)], `pick-a-pic-${slugify(gallery.ev.title)}-${s.id}.${ext}`, { type: s.type }));
};
$('#vw-delete').onclick = async () => {
  const s = gallery.viewing;
  if (!s || !confirm('Delete this one from the gallery?')) return;
  await deleteShot(s.id);
  closeViewer();
  $('#gl-parts').innerHTML = '';
  renderGallery();
};

// ---------- offline support ----------
// After the first visit the app keeps working without internet.
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline mode unavailable', e));
}

mountLogos();
applyDelivery();
showLock();
