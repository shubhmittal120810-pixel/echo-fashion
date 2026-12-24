'use strict';

/**
 * Notify IndexNow-participating search engines (Bing, Yandex, Seznam, Naver)
 * that the site has been updated.
 *
 * Usage:
 *   npm run index:now
 *   npm run index:now -- https://echo-fashion.onrender.com/some-page
 *
 * The key is read from the public/<key>.txt verification file.
 * Google does not use IndexNow; submit the sitemap in Google Search Console.
 */

const fs = require('fs');
const path = require('path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SITE_URL = (process.env.PUBLIC_URL || 'https://echo-fashion.onrender.com').replace(/\/+$/, '');

function main() {
  const keyFiles = fs
    .readdirSync(PUBLIC_DIR)
    .filter((name) => /^[a-f0-9]{16,128}\.txt$/i.test(name));
  if (keyFiles.length === 0) {
    throw new Error('No IndexNow key file (public/<key>.txt) found.');
  }
  const keyFile = keyFiles[0];
  const key = fs.readFileSync(path.join(PUBLIC_DIR, keyFile), 'utf8').trim();
  const keyLocation = `${SITE_URL}/${keyFile}`;
  const host = new URL(SITE_URL).host;

  const args = process.argv.slice(2);
  const urlList = args.length > 0
    ? args
    : [`${SITE_URL}/`, `${SITE_URL}/assets/img/og-cover.jpg`];

  return fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, keyLocation, urlList })
  }).then(async (res) => {
    const text = await res.text();
    console.log(`IndexNow responded ${res.status} ${res.statusText}${text ? `: ${text.slice(0, 200)}` : ''}`);
    if (!res.ok) process.exitCode = 1;
  });
}

main().catch((err) => {
  console.error('IndexNow failed:', err.message);
  process.exitCode = 1;
});
