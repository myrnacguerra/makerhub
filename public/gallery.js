// Event gallery: every approved photo/GIF is kept on the iPad (IndexedDB),
// grouped by event, and can be exported as zip files.

const DB_NAME = 'pick-a-pic';
const STORE = 'shots';

let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
        s.createIndex('event', 'eventId');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

// ---------- CRC-32 (needed by the zip format) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------- gallery records ----------
/**
 * Saves one approved result. The CRC is worked out now (a few MB at most) so
 * that building a zip later needs no heavy work on the iPad.
 */
export async function addShot({ eventId, blob, format, thumb }) {
  // Stored as raw bytes, not as a Blob: iPad Safari can lose Blobs kept in
  // IndexedDB (they come back empty or unreadable after Safari restarts).
  const data = await blob.arrayBuffer();
  const rec = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    eventId,
    createdAt: Date.now(),
    format,
    type: blob.type,
    size: data.byteLength,
    crc: crc32(new Uint8Array(data)),
    data,
    thumbData: thumb ? await thumb.arrayBuffer() : null,
  };
  await run('readwrite', (s) => s.put(rec));
  return rec;
}

/** The saved picture as a Blob (works for old records that kept a Blob). */
export function shotBlob(rec) {
  return rec.data ? new Blob([rec.data], { type: rec.type }) : rec.blob;
}
export function thumbBlob(rec) {
  if (rec.thumbData) return new Blob([rec.thumbData], { type: 'image/jpeg' });
  return rec.thumb || shotBlob(rec);
}

/**
 * Reads a saved picture and checks it is whole. Returns its bytes, or null
 * when it is empty, unreadable or damaged.
 */
export async function readShot(rec) {
  try {
    const bytes = new Uint8Array(rec.data || await rec.blob.arrayBuffer());
    if (!bytes.length || bytes.length !== rec.size) return null;
    if (rec.crc !== undefined && crc32(bytes) !== rec.crc) return null;
    return bytes;
  } catch {
    return null;
  }
}

export function listShots(eventId) {
  return run('readonly', (s) => s.index('event').getAll(eventId))
    .then((rows) => rows.sort((a, b) => a.createdAt - b.createdAt));
}

export function countShots(eventId) {
  return run('readonly', (s) => s.index('event').count(eventId));
}

export function deleteShot(id) {
  return run('readwrite', (s) => s.delete(id));
}

export async function deleteEventShots(eventId) {
  const keys = await run('readonly', (s) => s.index('event').getAllKeys(eventId));
  if (keys.length) await run('readwrite', (s) => { keys.forEach((k) => s.delete(k)); return null; });
  return keys.length;
}

// ---------- zip (stored, not compressed: JPEG and GIF are already compressed) ----------
const enc = new TextEncoder();

function dosDateTime(ms) {
  const d = new Date(ms);
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((Math.max(d.getFullYear(), 1980) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** entries: [{ name, bytes, size, crc, date }] -> Blob (application/zip) */
export function makeZip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const { time, date } = dosDateTime(e.date);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);          // version needed
    lh.setUint16(6, 0x0800, true);      // UTF-8 names
    lh.setUint16(8, 0, true);           // stored
    lh.setUint16(10, time, true);
    lh.setUint16(12, date, true);
    lh.setUint32(14, e.crc, true);
    lh.setUint32(18, e.size, true);
    lh.setUint32(22, e.size, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, e.bytes);

    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, time, true);
    ch.setUint16(14, date, true);
    ch.setUint32(16, e.crc, true);
    ch.setUint32(20, e.size, true);
    ch.setUint32(24, e.size, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + e.size;
  }
  const cdSize = central.reduce((n, p) => n + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

export function slugify(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event';
}

/**
 * Splits a gallery into zip files of at most `maxBytes` each (the iPad 6th
 * gen has 2 GB of memory, so smaller parts are safer to share). Every
 * picture is read and checked first; damaged ones are left out and counted.
 */
export async function buildZips(shots, eventName, maxBytes = 100 * 1024 * 1024, onProgress = () => {}) {
  const slug = slugify(eventName);
  const groups = [];
  let cur = [], size = 0, bad = 0;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const bytes = await readShot(s);
    onProgress((i + 1) / shots.length);
    if (!bytes) { bad++; continue; }
    if (cur.length && size + bytes.length > maxBytes) { groups.push(cur); cur = []; size = 0; }
    const d = new Date(s.createdAt);
    const hhmm = `${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    cur.push({
      name: `${slug}/${String(i + 1).padStart(3, '0')}-${hhmm}-${s.format === 'gif' ? 'boomerang.gif' : 'photo.jpg'}`,
      bytes, size: bytes.length, crc: s.crc ?? crc32(bytes), date: s.createdAt,
    });
    size += bytes.length;
  }
  if (cur.length) groups.push(cur);
  const zips = groups.map((g, i) => {
    const blob = makeZip(g);
    const suffix = groups.length > 1 ? `-part${i + 1}of${groups.length}` : '';
    return { file: new File([blob], `${slug}${suffix}.zip`, { type: 'application/zip' }), count: g.length, size: blob.size };
  });
  return { zips, bad };
}

/** The pictures as separate files, in groups (for "Save to Photos" / AirDrop). */
export async function buildPhotoGroups(shots, eventName, perGroup = 20) {
  const slug = slugify(eventName);
  const files = [];
  let bad = 0;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const bytes = await readShot(s);
    if (!bytes) { bad++; continue; }
    const ext = s.format === 'gif' ? 'gif' : 'jpg';
    files.push(new File([bytes], `${slug}-${String(i + 1).padStart(3, '0')}.${ext}`, { type: s.type }));
  }
  const groups = [];
  for (let i = 0; i < files.length; i += perGroup) groups.push(files.slice(i, i + perGroup));
  return { groups, bad };
}
