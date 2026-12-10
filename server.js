// Pick a Pic server: serves the booth app and stores photos/GIFs so guests can
// download them by scanning a QR code. No dependencies: Node 18+.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { wordmarkSVG } from './public/logo.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PORT = Number(process.env.PORT) || 3000;
const UPLOAD_KEY = process.env.UPLOAD_KEY || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const RETENTION_DAYS = Number(process.env.RETENTION_DAYS ?? 30);
const MAX_BYTES = 25 * 1024 * 1024;

const UPLOAD_TYPES = { 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/png': 'png' };
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.gif': 'image/gif', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
};
const ID_RE = /^[A-Za-z0-9_-]{12}$/;

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json', ...CORS });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Upload-Key',
};

function keyValid(req) {
  if (!UPLOAD_KEY) return true;
  const got = Buffer.from(String(req.headers['x-upload-key'] || ''));
  const want = Buffer.from(UPLOAD_KEY);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0] || (req.socket.encrypted ? 'https' : 'http');
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

function looksLike(type, buf) {
  if (type === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (type === 'image/gif') return buf.subarray(0, 4).toString('latin1') === 'GIF8';
  if (type === 'image/png') return buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  return false;
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function findUpload(id) {
  if (!ID_RE.test(id)) return null;
  for (const ext of Object.values(UPLOAD_TYPES)) {
    const p = path.join(UPLOAD_DIR, `${id}.${ext}`);
    try { await fsp.access(p); return { file: p, ext }; } catch { /* try next */ }
  }
  return null;
}

async function handleUpload(req, res) {
  if (!keyValid(req)) return json(res, 401, { error: 'bad upload key' });
  const type = String(req.headers['content-type'] || '').split(';')[0].trim();
  const ext = UPLOAD_TYPES[type];
  if (!ext) return json(res, 415, { error: 'unsupported type' });
  let buf;
  try { buf = await readBody(req, MAX_BYTES); } catch (e) { return json(res, e.status || 400, { error: e.message }); }
  if (!looksLike(type, buf)) return json(res, 400, { error: 'not an image' });
  const id = crypto.randomBytes(9).toString('base64url');
  await fsp.writeFile(path.join(UPLOAD_DIR, `${id}.${ext}`), buf);
  const base = baseUrl(req);
  json(res, 201, { id, url: `${base}/p/${id}`, fileUrl: `${base}/f/${id}` });
}

const WORDMARK = wordmarkSVG('#ffffff');

function downloadPage(id, ext) {
  const isGif = ext === 'gif';
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Your Pick a Pic ${isGif ? 'GIF' : 'photo'}</title>
<meta name="theme-color" content="#0B0B0B">
<link rel="icon" href="/assets/logo-icon.svg" type="image/svg+xml">
<style>
*{box-sizing:border-box}body{margin:0;background:#0B0B0B;color:#fff;font-family:-apple-system,"Helvetica Neue",Helvetica,Arial,sans-serif;text-align:center;padding:28px 20px 48px}
.logo{width:170px;margin:4px auto 26px}.logo svg{width:100%;height:auto;display:block}
img.pic{width:100%;max-width:520px;border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.6);display:block;margin:0 auto}
h1{font-size:26px;margin:26px 0 8px;letter-spacing:-.02em}p{color:#aaa;margin:0 auto 22px;max-width:420px;line-height:1.45}
a.btn{display:inline-block;background:#FFD400;color:#0B0B0B;font-weight:800;font-size:18px;padding:16px 34px;border-radius:999px;text-decoration:none}
.tip{font-size:14px;margin-top:22px}
</style></head><body>
<div class="logo">${WORDMARK}</div>
<img class="pic" src="/f/${id}" alt="Your Pick a Pic ${isGif ? 'GIF' : 'photo'}">
<h1>Here’s your ${isGif ? 'boomerang' : 'photo'}!</h1>
<p>On iPhone, press and hold the ${isGif ? 'GIF' : 'photo'} and tap <strong>Save to Photos</strong>.</p>
<a class="btn" href="/f/${id}?download=1" download="pick-a-pic-${id}.${ext}">Download</a>
<p class="tip">Thanks for stopping by the booth ✦</p>
</body></html>`;
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  try {
    const stat = await fsp.stat(file);
    if (!stat.isFile()) throw new Error();
    send(res, 200, await fsp.readFile(file), {
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
  } catch {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    if (req.method === 'OPTIONS' && p.startsWith('/api/')) return send(res, 204, '', CORS);
    if (p === '/api/health' && req.method === 'GET') {
      return json(res, 200, { ok: true, keyRequired: Boolean(UPLOAD_KEY), keyValid: keyValid(req) });
    }
    if (p === '/api/upload' && req.method === 'POST') return await handleUpload(req, res);

    let m = p.match(/^\/p\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const up = await findUpload(m[1]);
      if (!up) return send(res, 404, '<h1 style="font-family:sans-serif">This photo has expired or does not exist.</h1>', { 'Content-Type': 'text/html; charset=utf-8' });
      return send(res, 200, downloadPage(m[1], up.ext), {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; img-src 'self'",
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
      });
    }

    m = p.match(/^\/f\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const up = await findUpload(m[1]);
      if (!up) return send(res, 404, 'Not found');
      const headers = {
        'Content-Type': MIME['.' + up.ext],
        'Cache-Control': 'public, max-age=86400',
        'X-Robots-Tag': 'noindex',
      };
      if (url.searchParams.has('download')) headers['Content-Disposition'] = `attachment; filename="pick-a-pic-${m[1]}.${up.ext}"`;
      return send(res, 200, await fsp.readFile(up.file), headers);
    }

    if (req.method === 'GET' || req.method === 'HEAD') return await serveStatic(req, res, p);
    send(res, 405, 'Method not allowed');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, 'Server error');
  }
});

// Delete uploads older than RETENTION_DAYS (0 = keep forever).
async function cleanup() {
  if (!(RETENTION_DAYS > 0)) return;
  const cutoff = Date.now() - RETENTION_DAYS * 86400000;
  for (const name of await fsp.readdir(UPLOAD_DIR)) {
    const f = path.join(UPLOAD_DIR, name);
    try { if ((await fsp.stat(f)).mtimeMs < cutoff) await fsp.unlink(f); } catch { /* ignore */ }
  }
}
cleanup();
setInterval(cleanup, 3600000).unref();

server.listen(PORT, () => {
  console.log(`Pick a Pic running on http://localhost:${PORT}`);
  if (!UPLOAD_KEY) console.log('Tip: set UPLOAD_KEY so only your booth can upload photos.');
});
