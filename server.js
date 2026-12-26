'use strict';

/**
 * ÉCHO — Wear Your Own Story
 * Zero-dependency Node.js server: static site, dynamic social meta tags,
 * robots.txt / sitemap.xml and a small waitlist API persisted to JSON.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.resolve(__dirname, 'public');
const INDEX_FILE = path.join(PUBLIC_DIR, 'index.html');
const WAITLIST_FILE = path.resolve(process.env.ECHO_WAITLIST_FILE || path.join(__dirname, 'data', 'waitlist.json'));
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
let sql = null;
if (DATABASE_URL) {
  // Loaded lazily so local/offline use with the JSON file needs no dependencies.
  const { neon } = require('@neondatabase/serverless');
  sql = neon(DATABASE_URL);
}
const { createEmployeeApp } = require('./lib/employee');
const MAX_BODY_BYTES = 8192;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg', '.txt', '.xml']);
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const rateBuckets = new Map();
const gzipCache = new Map();
const indexCache = { mtimeMs: 0, template: '' };

function createServer() {
  const employeeApp = createEmployeeApp({
    sql,
    env: process.env,
    helpers: { send, sendJson, sendText, baseHeaders, getOrigin, getClientIp }
  });
  return http.createServer((req, res) => handleRequest(req, res, employeeApp));
}

/* --------------------------------------------------------------------------
   Helpers
   -------------------------------------------------------------------------- */
function escapeHtmlAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getOrigin(req) {
  if (process.env.PUBLIC_URL) {
    try {
      const configured = new URL(process.env.PUBLIC_URL);
      return (configured.origin + configured.pathname).replace(/\/+$/, '');
    } catch (err) {
      // Fall through to request headers.
    }
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const proto = forwardedProto === 'https' || forwardedProto === 'http'
    ? forwardedProto
    : (req.socket.encrypted ? 'https' : 'http');
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const host = /^[a-z0-9.\-:[\]]+$/i.test(rawHost) ? rawHost : `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function baseHeaders(extra) {
  return Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'"
  }, extra || {});
}

function prefersGzip(req) {
  return /\bgzip\b/.test(String(req.headers['accept-encoding'] || '').toLowerCase());
}

function send(req, res, status, headers, body, compressible) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const finalHeaders = Object.assign({}, headers);

  if (compressible && buf.length > 1024 && prefersGzip(req)) {
    const cacheKey = finalHeaders['X-Cache-Key'];
    delete finalHeaders['X-Cache-Key'];
    if (cacheKey) {
      const hit = gzipCache.get(cacheKey);
      if (hit) buf = hit;
      else {
        buf = zlib.gzipSync(buf, { level: 6 });
        if (gzipCache.size > 80) gzipCache.clear();
        gzipCache.set(cacheKey, buf);
      }
    } else {
      buf = zlib.gzipSync(buf, { level: 6 });
    }
    finalHeaders['Content-Encoding'] = 'gzip';
    finalHeaders['Vary'] = finalHeaders['Vary'] || 'Accept-Encoding';
  } else {
    delete finalHeaders['X-Cache-Key'];
  }

  finalHeaders['Content-Length'] = String(buf.length);
  res.writeHead(status, finalHeaders);
  if (req.method === 'HEAD') res.end();
  else res.end(buf);
}

function sendJson(req, res, status, payload, extraHeaders) {
  send(
    req,
    res,
    status,
    baseHeaders(Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders || {})),
    JSON.stringify(payload),
    false
  );
}

function sendText(req, res, status, text, extraHeaders) {
  send(
    req,
    res,
    status,
    baseHeaders(Object.assign({
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store'
    }, extraHeaders || {})),
    text,
    false
  );
}

/* --------------------------------------------------------------------------
   Static files + templated index
   -------------------------------------------------------------------------- */
function getIndexTemplate() {
  const stat = fs.statSync(INDEX_FILE);
  if (indexCache.mtimeMs !== stat.mtimeMs || !indexCache.template) {
    indexCache.template = fs.readFileSync(INDEX_FILE, 'utf8');
    indexCache.mtimeMs = stat.mtimeMs;
  }
  return indexCache.template;
}

function serveIndex(req, res) {
  let html;
  try {
    html = getIndexTemplate();
  } catch (err) {
    console.error('Could not read index.html:', err.message);
    sendText(req, res, 500, 'Something went wrong. Please try again shortly.');
    return;
  }
  const origin = escapeHtmlAttr(getOrigin(req));
  html = html.replace(/\{\{SITE_URL\}\}/g, origin);
  const stat = fs.statSync(INDEX_FILE);
  send(req, res, 200, baseHeaders({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Cache-Key': `index:${stat.mtimeMs}:${origin}`
  }), html, true);
}

function serveStatic(req, res, rawPathname) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawPathname);
  } catch (err) {
    sendText(req, res, 400, 'Bad request.');
    return;
  }

  if (pathname === '/' || pathname === '') {
    serveIndex(req, res);
    return;
  }
  if (pathname === '/index.html') {
    res.writeHead(301, baseHeaders({ Location: '/' }));
    res.end();
    return;
  }
  if (pathname.includes('\0')) {
    sendText(req, res, 400, 'Bad request.');
    return;
  }

  const relative = pathname.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relative);
  const relCheck = path.relative(PUBLIC_DIR, filePath);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    sendText(req, res, 403, 'Forbidden.');
    return;
  }
  if (relCheck.split(path.sep).some((segment) => segment.startsWith('.'))) {
    sendText(req, res, 404, 'Not found.');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      sendText(req, res, 404, 'This page is not part of ÉCHO (yet).');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const isText = COMPRESSIBLE.has(ext);
    const cacheControl = isText ? 'no-cache' : 'public, max-age=86400';
    const headers = baseHeaders({
      'Content-Type': type,
      'Cache-Control': cacheControl,
      'X-Cache-Key': `${filePath}:${stat.size}:${stat.mtimeMs}`
    });

    fs.readFile(filePath, (readErr, buffer) => {
      if (readErr) {
        console.error('Static read error:', readErr.message);
        sendText(req, res, 500, 'Something went wrong. Please try again shortly.');
        return;
      }
      send(req, res, 200, headers, buffer, isText);
    });
  });
}

/* --------------------------------------------------------------------------
   SEO helpers
   -------------------------------------------------------------------------- */
function serveRobots(req, res) {
  const origin = getOrigin(req);
  sendText(req, res, 200,
    `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`,
    { 'Cache-Control': 'public, max-age=3600' }
  );
}

function serveSitemap(req, res) {
  const origin = escapeHtmlAttr(getOrigin(req));
  const lastmod = fs.statSync(INDEX_FILE).mtime.toISOString().slice(0, 10);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    '  <url>\n' +
    `    <loc>${origin}/</loc>\n` +
    `    <lastmod>${lastmod}</lastmod>\n` +
    '    <changefreq>weekly</changefreq>\n' +
    '    <priority>1.0</priority>\n' +
    '  </url>\n' +
    '</urlset>\n';
  send(req, res, 200, baseHeaders({
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=3600'
  }), xml, true);
}

/* --------------------------------------------------------------------------
   Waitlist storage + API
   Production uses Neon Postgres when DATABASE_URL is set; local/dev falls back
   to data/waitlist.json.
   -------------------------------------------------------------------------- */
let waitlistTableReady = null;

function ensureWaitlistTable() {
  if (!sql) return Promise.resolve();
  if (!waitlistTableReady) {
    waitlistTableReady = sql`
      CREATE TABLE IF NOT EXISTS waitlist (
        id UUID PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        source TEXT NOT NULL DEFAULT 'website'
      )
    `.catch((err) => {
      waitlistTableReady = null;
      throw err;
    });
  }
  return waitlistTableReady;
}

async function addWaitlistEntryToDb(email) {
  await ensureWaitlistTable();
  const inserted = await sql`
    INSERT INTO waitlist (id, email, created_at, source)
    VALUES (${crypto.randomUUID()}, ${email}, ${new Date().toISOString()}, 'website')
    ON CONFLICT (email) DO NOTHING
    RETURNING id
  `;
  return inserted.length === 0;
}

function readWaitlist() {
  try {
    if (!fs.existsSync(WAITLIST_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(WAITLIST_FILE, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.entries)) return parsed.entries;
    return [];
  } catch (err) {
    console.error('Waitlist read error:', err.message);
    return [];
  }
}

function writeWaitlist(entries) {
  const dir = path.dirname(WAITLIST_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${WAITLIST_FILE}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify({ updated_at: new Date().toISOString(), entries }, null, 2) + '\n';
  fs.writeFileSync(tmp, payload, 'utf8');
  fs.renameSync(tmp, WAITLIST_FILE);
}

function getClientIp(req) {
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cf) return cf;
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (xff) return xff;
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const recent = (rateBuckets.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ip, recent);
  if (rateBuckets.size > 5000) {
    for (const [key, values] of rateBuckets) {
      if (!values.some((ts) => now - ts < RATE_LIMIT_WINDOW_MS)) rateBuckets.delete(key);
    }
  }
  return false;
}

function readJsonBody(req, res, callback) {
  const chunks = [];
  let size = 0;
  let finished = false;

  req.on('data', (chunk) => {
    if (finished) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      finished = true;
      sendJson(req, res, 413, { success: false, error: 'Request is too large.' });
      req.resume();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (finished) return;
    finished = true;
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (!raw) {
      sendJson(req, res, 400, { success: false, error: 'Please send a JSON body with an email address.' });
      return;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch (err) {
      sendJson(req, res, 400, { success: false, error: 'Invalid JSON.' });
      return;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(req, res, 400, { success: false, error: 'Invalid request body.' });
      return;
    }
    callback(body);
  });

  req.on('error', () => {
    if (finished) return;
    finished = true;
    sendJson(req, res, 500, { success: false, error: 'Could not read the request.' });
  });
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  if (!email || email.length > 254) return false;
  if (email.includes('..')) return false;
  const at = email.lastIndexOf('@');
  if (at <= 0) return false;
  const domain = email.slice(at + 1);
  if (!domain.includes('.')) return false;
  const tld = domain.slice(domain.lastIndexOf('.') + 1);
  if (!/^[A-Za-z]{2,}$/.test(tld)) return false;
  return EMAIL_RE.test(email);
}

function handleWaitlistPost(req, res) {
  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    sendJson(req, res, 429, { success: false, error: 'Too many tries in a short time. Please wait a few minutes and try again.' }, { 'Retry-After': '600' });
    req.resume();
    return;
  }

  readJsonBody(req, res, async (body) => {
    try {
      // Honeypot: silently accept without storing when a bot fills the hidden field.
      if (typeof body.website === 'string' && body.website.trim() !== '') {
        sendJson(req, res, 201, { success: true, duplicate: false, message: 'You are on the list.' });
        return;
      }

      const email = normalizeEmail(body.email);
      if (!isValidEmail(email)) {
        sendJson(req, res, 400, { success: false, error: 'Please enter a valid email address.' });
        return;
      }

      if (sql) {
        const duplicate = await addWaitlistEntryToDb(email);
        if (duplicate) {
          sendJson(req, res, 200, { success: true, duplicate: true, message: 'You are already on the list.' });
          return;
        }
        console.log('New Chapter 01 list signup — saved to database.');
        sendJson(req, res, 201, { success: true, duplicate: false, message: 'You are on the list.' });
        return;
      }

      const entries = readWaitlist();
      const existing = entries.find((entry) => entry && entry.email === email);
      if (existing) {
        sendJson(req, res, 200, { success: true, duplicate: true, message: 'You are already on the list.' });
        return;
      }

      entries.push({
        id: crypto.randomUUID(),
        email,
        created_at: new Date().toISOString(),
        source: 'website'
      });
      writeWaitlist(entries);

      console.log(`New Chapter 01 list signup — total ${entries.length}.`);
      sendJson(req, res, 201, { success: true, duplicate: false, message: 'You are on the list.' });
    } catch (err) {
      console.error('Waitlist error:', err.message);
      sendJson(req, res, 500, { success: false, message: 'Something went wrong on our side. Please try again in a moment.' });
    }
  });
}

/* --------------------------------------------------------------------------
   Router
   -------------------------------------------------------------------------- */
function handleRequest(req, res, employeeApp) {
  const method = (req.method || 'GET').toUpperCase();
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch (err) {
    sendText(req, res, 400, 'Bad request.');
    return;
  }
  const pathname = url.pathname;

  // Employee mobile app API + Android download page (see lib/employee).
  if (employeeApp && employeeApp.shouldHandle(pathname)) {
    employeeApp.handle(req, res).catch((err) => {
      console.error('Employee app handler error:', err && err.message ? err.message : err);
      if (!res.headersSent) {
        sendJson(req, res, 500, { success: false, error: 'Something went wrong. Please try again shortly.', code: 'INTERNAL_ERROR' });
      } else {
        try { res.end(); } catch (e) { /* ignore */ }
      }
    });
    return;
  }

  // API
  if (pathname === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(req, res, 405, { success: false, error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
      return;
    }
    sendJson(req, res, 200, { success: true, status: 'ok', service: 'echo-fashion', time: new Date().toISOString() });
    return;
  }

  if (pathname === '/api/waitlist') {
    if (method === 'POST') {
      handleWaitlistPost(req, res);
      return;
    }
    if (method === 'GET' || method === 'HEAD') {
      sendJson(req, res, 405, { success: false, error: 'Use POST to join the list.' }, { Allow: 'POST' });
      return;
    }
    sendJson(req, res, 405, { success: false, error: 'Method not allowed.' }, { Allow: 'POST' });
    return;
  }

  if (pathname.startsWith('/api/')) {
    sendJson(req, res, 404, { success: false, error: 'API route not found.' });
    return;
  }

  // SEO
  if (pathname === '/robots.txt') {
    if (method !== 'GET' && method !== 'HEAD') { sendText(req, res, 405, 'Method not allowed.', { Allow: 'GET, HEAD' }); return; }
    serveRobots(req, res);
    return;
  }
  if (pathname === '/sitemap.xml') {
    if (method !== 'GET' && method !== 'HEAD') { sendText(req, res, 405, 'Method not allowed.', { Allow: 'GET, HEAD' }); return; }
    serveSitemap(req, res);
    return;
  }

  // Static site
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(req, res, 405, 'Method not allowed.', { Allow: 'GET, HEAD' });
    return;
  }
  serveStatic(req, res, pathname);
}

/* --------------------------------------------------------------------------
   Start
   -------------------------------------------------------------------------- */
if (require.main === module) {
  const server = createServer();
  server.on('error', (err) => {
    console.error('Server error:', err.message);
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => {
    console.log(`ÉCHO is live locally at http://localhost:${PORT}`);
    console.log(sql ? 'Waitlist storage: Neon Postgres (DATABASE_URL)' : `Waitlist file: ${WAITLIST_FILE}`);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createServer, PORT, WAITLIST_FILE };
