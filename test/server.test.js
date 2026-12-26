'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Point the waitlist at a throwaway file BEFORE loading the server module.
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'echo-fashion-test-'));
const tmpWaitlist = path.join(tmpDir, 'waitlist.json');
process.env.ECHO_WAITLIST_FILE = tmpWaitlist;
// This suite exercises the local JSON fallback. Node runs each test file in its own
// process, so removing DATABASE_URL here keeps the Neon-backed employee suite isolated.
delete process.env.DATABASE_URL;

const { createServer } = require('../server.js');

let server;
let baseUrl;

test.before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('serves the landing page with resolved social URLs and security headers', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  const html = await res.text();
  assert.match(html, /ÉCHO/);
  assert.ok(!html.includes('{{SITE_URL}}'), 'template placeholders should be resolved');
  assert.ok(html.includes(`<link rel="canonical" href="${baseUrl}/">`));
  assert.ok(html.includes(`content="${baseUrl}/assets/img/og-cover.jpg"`));
  assert.ok(html.includes('id="opening"'));
  assert.ok(html.includes('/assets/img/echo-poster.jpg'));
});

test('uses forwarded host/proto headers for public URLs', async () => {
  const res = await fetch(`${baseUrl}/`, {
    headers: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'echo.example.com' }
  });
  const html = await res.text();
  assert.ok(html.includes('href="https://echo.example.com/"'));
  assert.ok(html.includes('https://echo.example.com/assets/img/og-cover.jpg'));
});

test('serves poster, og image, fonts and styles', async () => {
  const poster = await fetch(`${baseUrl}/assets/img/echo-poster.jpg`);
  assert.equal(poster.status, 200);
  assert.equal(poster.headers.get('content-type'), 'image/jpeg');
  assert.equal((await poster.arrayBuffer()).byteLength, 334003);

  const og = await fetch(`${baseUrl}/assets/img/og-cover.jpg`);
  assert.equal(og.status, 200);
  assert.equal(og.headers.get('content-type'), 'image/jpeg');

  const css = await fetch(`${baseUrl}/assets/css/style.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);

  const font = await fetch(`${baseUrl}/assets/fonts/BodoniModa-latin.woff2`);
  assert.equal(font.status, 200);
  assert.equal(font.headers.get('content-type'), 'font/woff2');

  const manifest = await fetch(`${baseUrl}/site.webmanifest`);
  assert.equal(manifest.status, 200);
  assert.match(manifest.headers.get('content-type'), /manifest\+json/);
});

test('blocks path traversal and missing pages', async () => {
  const traversal = await fetch(`${baseUrl}/..%2f..%2fpackage.json`);
  assert.ok([403, 404].includes(traversal.status));
  const missing = await fetch(`${baseUrl}/does-not-exist`);
  assert.equal(missing.status, 404);
  const apiMissing = await fetch(`${baseUrl}/api/nope`);
  assert.equal(apiMissing.status, 404);
});

test('serves health, robots.txt and sitemap.xml', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);
  const healthJson = await health.json();
  assert.equal(healthJson.status, 'ok');
  assert.equal(healthJson.service, 'echo-fashion');

  const robots = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.match(robotsText, /Disallow: \/api\//);
  assert.ok(robotsText.includes(`Sitemap: ${baseUrl}/sitemap.xml`));

  const sitemap = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(sitemap.status, 200);
  const sitemapXml = await sitemap.text();
  assert.ok(sitemapXml.includes(`<loc>${baseUrl}/</loc>`));
});

test('waitlist: validates, stores, deduplicates, and ignores honeypot', async () => {
  const post = (body) => fetch(`${baseUrl}/api/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  // GET is not allowed
  const getRes = await fetch(`${baseUrl}/api/waitlist`);
  assert.equal(getRes.status, 405);

  // invalid emails
  for (const email of ['', 'not-an-email', 'a@b', 'a@b.c', 'two..dots@example.com', 'x @example.com', 'x@example', 42]) {
    const res = await post({ email });
    assert.equal(res.status, 400, `expected 400 for ${JSON.stringify(email)}`);
    const json = await res.json();
    assert.equal(json.success, false);
  }

  // valid signup (normalised to lowercase)
  const first = await post({ email: '  First.Reader@Example.COM ' });
  assert.equal(first.status, 201);
  const firstJson = await first.json();
  assert.equal(firstJson.success, true);
  assert.equal(firstJson.duplicate, false);

  const stored = JSON.parse(fs.readFileSync(tmpWaitlist, 'utf8'));
  assert.equal(stored.entries.length, 1);
  assert.equal(stored.entries[0].email, 'first.reader@example.com');
  assert.ok(stored.entries[0].created_at);
  assert.ok(stored.entries[0].id);

  // duplicate signup
  const second = await post({ email: 'first.reader@example.com' });
  assert.equal(second.status, 200);
  const secondJson = await second.json();
  assert.equal(secondJson.success, true);
  assert.equal(secondJson.duplicate, true);
  assert.equal(JSON.parse(fs.readFileSync(tmpWaitlist, 'utf8')).entries.length, 1);

  // honeypot: accepted for bots, never stored
  const bot = await post({ email: 'bot@example.com', website: 'https://spam.example' });
  assert.equal(bot.status, 201);
  assert.equal(JSON.parse(fs.readFileSync(tmpWaitlist, 'utf8')).entries.length, 1);

  // malformed JSON and oversized body
  const bad = await fetch(`${baseUrl}/api/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json'
  });
  assert.equal(bad.status, 400);

  const big = await post({ email: 'big@example.com', padding: 'x'.repeat(10000) });
  assert.equal(big.status, 413);
});

test('waitlist: rate limits repeated attempts per client IP', async () => {
  // Uses a dedicated forwarded IP so earlier tests do not affect the bucket.
  const results = [];
  for (let i = 0; i < 22; i++) {
    const res = await fetch(`${baseUrl}/api/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.77' },
      body: JSON.stringify({ email: `person${i}@example.com` })
    });
    results.push(res.status);
  }
  assert.ok(results.includes(429), 'expected a 429 after the per-IP limit');
});
