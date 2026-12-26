'use strict';

const QRCode = require('qrcode');
const sec = require('./security');

const APP_NAME = 'ÉCHO Employee';

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (!bytes || !Number.isFinite(bytes)) return null;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  // 26 December 2026, 10:30 IST
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
    hour12: false
  }).format(date) + ' IST';
}

const INSTALL_STEPS = [
  'Scan the QR code with your Android phone camera (or open this page on the phone and tap “Download Android App”).',
  'When the download finishes, open the APK file. If Android asks, allow “Install unknown apps” for your browser.',
  'Tap Install and open ÉCHO Employee. The app is distributed directly by ÉCHO for staff, outside the Play Store.',
  'Sign in with the Employee ID and temporary password from your administrator. You will choose a new password on first login.'
];

function buildReleaseInfo(origin, config) {
  const base = (origin || config.publicUrl || '').replace(/\/+$/, '');
  return {
    appName: APP_NAME,
    version: config.appVersion,
    platform: 'Android',
    filename: 'echo-employee.apk',
    downloadUrl: config.apkUrl,
    pageUrl: base ? `${base}/employee-app` : '/employee-app',
    qrUrl: base ? `${base}/employee-app/qr.png` : '/employee-app/qr.png',
    qrSvgUrl: base ? `${base}/employee-app/qr.svg` : '/employee-app/qr.svg',
    sizeBytes: config.apkSizeBytes,
    sizeLabel: formatBytes(config.apkSizeBytes),
    sha256: config.apkSha256 || null,
    updatedAt: config.apkUpdatedAt || null,
    updatedLabel: formatDate(config.apkUpdatedAt),
    minimumAndroid: config.androidMinimum,
    installSteps: INSTALL_STEPS
  };
}

function createDownloadPage({ config, helpers }) {
  const { send, baseHeaders } = helpers;
  const qrCache = new Map();

  async function qrPngBuffer() {
    const key = `png:${config.apkUrl}`;
    if (!qrCache.has(key)) {
      const buf = await QRCode.toBuffer(config.apkUrl, {
        type: 'png',
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#0b0b0cff', light: '#ffffffff' }
      });
      qrCache.set(key, buf);
    }
    return qrCache.get(key);
  }

  async function qrSvgString() {
    const key = `svg:${config.apkUrl}`;
    if (!qrCache.has(key)) {
      const svg = await QRCode.toString(config.apkUrl, {
        type: 'svg',
        width: 1024,
        margin: 3,
        errorCorrectionLevel: 'H',
        color: { dark: '#0b0b0cff', light: '#ffffffff' }
      });
      qrCache.set(key, svg);
    }
    return qrCache.get(key);
  }

  function renderHtml(origin) {
    const release = buildReleaseInfo(origin, config);
    const metaRows = [
      ['Version', release.version],
      ['File', release.filename],
      ['Size', release.sizeLabel || 'Shown after download'],
      ['Updated', release.updatedLabel || 'Current release'],
      ['Requires', release.minimumAndroid]
    ];
    if (release.sha256) metaRows.push(['SHA-256', release.sha256]);

    const metaHtml = metaRows
      .map(
        ([label, value]) =>
          `<div class="meta-item"><dt>${escapeHtml(label)}</dt><dd class="${label === 'SHA-256' ? 'mono' : ''}">${escapeHtml(value)}</dd></div>`
      )
      .join('\n          ');

    const stepsHtml = release.installSteps
      .map((step, i) => `<li><span class="step-num">${String(i + 1).padStart(2, '0')}</span><p>${escapeHtml(step)}</p></li>`)
      .join('\n          ');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#0b0b0c">
  <meta name="robots" content="noindex, nofollow">
  <title>${escapeHtml(APP_NAME)} — Android App Download | ÉCHO</title>
  <meta name="description" content="Official download page for the ÉCHO Employee Android app. Scan the QR code to install the latest release.">
  <link rel="icon" href="/assets/img/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/assets/img/favicon-32.png" sizes="32x32" type="image/png">
  <link rel="stylesheet" href="/employee-app.css">
</head>
<body>
  <div class="ea-shell">
    <header class="ea-nav">
      <a class="ea-brand" href="/" aria-label="ÉCHO home">
        <img src="/assets/img/icon-512.png" width="44" height="44" alt="">
        <span class="ea-brand-word">ÉCHO</span>
      </a>
      <a class="ea-nav-link" href="/">echo-fashion.onrender.com</a>
    </header>

    <main>
      <section class="ea-hero">
        <div class="ea-hero-copy">
          <p class="ea-eyebrow">Internal Staff Application</p>
          <h1>ÉCHO <em>Employee</em></h1>
          <p class="ea-lede">The private workspace for ÉCHO staff — attendance, leave, tasks, inventory, orders and announcements, in one elegant Android app.</p>
          <ul class="ea-pills" aria-label="App facts">
            <li>Android APK</li>
            <li>Version ${escapeHtml(release.version)}</li>
            <li>Official ÉCHO build</li>
          </ul>
          <div class="ea-actions">
            <a class="ea-btn ea-btn--primary" href="${escapeHtml(release.downloadUrl)}" rel="noopener">Download Android App</a>
            <a class="ea-btn ea-btn--ghost" href="/employee-app/qr.svg">Download QR poster (SVG)</a>
          </div>
          <dl class="ea-meta">
          ${metaHtml}
          </dl>
        </div>

        <aside class="ea-qr-card" aria-label="QR code to download the app">
          <p class="ea-qr-label">Scan to install</p>
          <div class="ea-qr-frame">
            <img src="/employee-app/qr.png" width="512" height="512" alt="QR code linking to the ÉCHO Employee APK download">
          </div>
          <p class="ea-qr-caption">Point an Android camera at the code to download the APK directly.</p>
          <p class="ea-qr-url">${escapeHtml(release.downloadUrl)}</p>
        </aside>
      </section>

      <section class="ea-section" aria-labelledby="install-title">
        <p class="ea-eyebrow">Installation</p>
        <h2 id="install-title">From scan to sign-in in four steps</h2>
        <ol class="ea-steps">
          ${stepsHtml}
        </ol>
      </section>

      <section class="ea-section ea-notes" aria-labelledby="notes-title">
        <p class="ea-eyebrow">Good to know</p>
        <h2 id="notes-title">Secure, official and always up to date</h2>
        <div class="ea-note-grid">
          <article class="ea-note">
            <h3>One stable link</h3>
            <p>This page, the button and the QR code always point to the latest official release. Share <span class="ea-url">${escapeHtml(release.pageUrl)}</span> with staff or scan the QR code — when a new version is published, simply install it again and the same QR code keeps working.</p>
          </article>
          <article class="ea-note">
            <h3>Built for staff only</h3>
            <p>Downloading the app does not give access to any data. Every screen requires an active Employee ID, password and role permission granted by an administrator.</p>
          </article>
          <article class="ea-note">
            <h3>No secrets on the phone</h3>
            <p>The Android app contains no database credentials or API secrets. It talks only to the ÉCHO employee API over HTTPS and stores your session token in encrypted device storage.</p>
          </article>
          <article class="ea-note">
            <h3>Need help?</h3>
            <p>Forgot your password? Choose “Forgot password?” in the app and your administrator will issue a one-time reset code. Accounts are created by administrators only.</p>
          </article>
        </div>
      </section>
    </main>

    <footer class="ea-footer">
      <span>© ÉCHO Fashion — internal use only</span>
      <a href="/">Main website</a>
    </footer>
  </div>
</body>
</html>
`;
  }

  async function handlePage(req, res) {
    const origin = helpers.getOrigin(req);
    const html = renderHtml(origin);
    send(
      req,
      res,
      200,
      baseHeaders({
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Robots-Tag': 'noindex, nofollow'
      }),
      html,
      true
    );
  }

  async function handleQrPng(req, res) {
    const buf = await qrPngBuffer();
    send(
      req,
      res,
      200,
      baseHeaders({
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
        'Content-Disposition': 'inline; filename="echo-employee-qr.png"'
      }),
      buf,
      false
    );
  }

  async function handleQrSvg(req, res) {
    const svg = await qrSvgString();
    send(
      req,
      res,
      200,
      baseHeaders({
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
        'Content-Disposition': 'inline; filename="echo-employee-qr.svg"'
      }),
      svg,
      false
    );
  }

  function handleDownload(req, res) {
    res.writeHead(302, baseHeaders({
      Location: config.apkUrl,
      'Cache-Control': 'no-store'
    }));
    res.end();
  }

  return {
    releaseInfo: (origin) => buildReleaseInfo(origin, config),
    handlePage,
    handleQrPng,
    handleQrSvg,
    handleDownload
  };
}

module.exports = { createDownloadPage, buildReleaseInfo, APP_NAME, INSTALL_STEPS };
