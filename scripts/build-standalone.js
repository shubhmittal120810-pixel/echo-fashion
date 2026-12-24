'use strict';

/**
 * Builds a single, fully self-contained HTML file of the ÉCHO site.
 *
 * - CSS, fonts, poster, noise texture and JS are embedded as data URIs / inline code.
 * - Opens by double-clicking on any modern browser, no server or internet required.
 * - Waitlist and share buttons automatically switch to honest offline behaviour.
 *
 * Usage: npm run build:standalone
 * Output: ECHO-standalone.html in the project root.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'ECHO-standalone.html');

const MIME = {
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function dataUri(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

function build() {
  let html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  let css = fs.readFileSync(path.join(PUBLIC, 'assets', 'css', 'style.css'), 'utf8');
  const js = fs.readFileSync(path.join(PUBLIC, 'assets', 'js', 'app.js'), 'utf8');

  // 1. Inline fonts and noise texture referenced by the CSS.
  css = css.replace(/url\("\.\.\/fonts\/([^"]+)"\)/g, (match, filename) => {
    const file = path.join(PUBLIC, 'assets', 'fonts', filename);
    return `url("${dataUri(file)}")`;
  });
  css = css.replace(/url\("\.\.\/img\/noise\.svg"\)/g, () => {
    return `url("${dataUri(path.join(PUBLIC, 'assets', 'img', 'noise.svg'))}")`;
  });

  // 2. Embed the supplied poster everywhere it is referenced.
  const posterUri = dataUri(path.join(PUBLIC, 'assets', 'img', 'echo-poster.jpg'));
  html = html.split('/assets/img/echo-poster.jpg').join(posterUri);

  // 3. Remove external asset references that do not make sense in a file:// single file.
  html = html
    .split(/\r?\n/)
    .filter((line) => {
      if (/\{\{SITE_URL\}\}/.test(line)) return false; // canonical / OG / Twitter URLs need a live origin
      if (/<link rel="preload"/.test(line)) return false;
      if (/<link rel="icon"|<link rel="apple-touch-icon"|<link rel="manifest"/.test(line)) return false;
      return true;
    })
    .join('\n');

  // 4. Add an inline SVG favicon instead of external icon files.
  const faviconSvg = fs.readFileSync(path.join(PUBLIC, 'assets', 'img', 'favicon.svg'), 'utf8');
  const faviconUri = `data:image/svg+xml;base64,${Buffer.from(faviconSvg, 'utf8').toString('base64')}`;
  html = html.replace(
    '<link rel="stylesheet" href="/assets/css/style.css">',
    `<link rel="icon" href="${faviconUri}" type="image/svg+xml">\n  <style>\n${css}\n  </style>`
  );

  // 5. Remove the external JS tag (it is inlined at the end of <body>).
  html = html.replace(/\s*<script src="\/assets\/js\/app\.js" defer><\/script>\r?\n?/, '\n');

  // 6. Offline mode patch: the page still works beautifully from file://, while the
  //    waitlist and link-sharing honestly explain that they need the live site.
  const offlinePatch = `
/* --------------------------------------------------------------------------
   Offline single-file mode (file://)
   - Waitlist form explains it needs the live site instead of failing silently.
   - Share buttons copy a ready-to-send message; WhatsApp opens with that text.
   -------------------------------------------------------------------------- */
(function () {
  'use strict';
  if (window.location.protocol !== 'file:') return;

  var SHARE_TEXT = 'ÉCHO — Wear Your Own Story. A new Indian fashion house is coming soon. Join the first chapter.';
  var emailInput = document.getElementById('waitlistEmail');
  var emailError = document.getElementById('emailError');
  var form = document.getElementById('waitlistForm');
  var toast = document.getElementById('toast');
  var toastTimer = null;

  function showToast(message) {
    if (!toast) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, 3800);
  }

  function setError(message) {
    if (!emailError || !emailInput) return;
    emailError.textContent = message || '';
    if (message) emailInput.setAttribute('aria-invalid', 'true');
    else emailInput.removeAttribute('aria-invalid');
  }

  if (emailInput && form) {
    emailInput.addEventListener('input', function () {
      if (emailError && emailError.textContent) setError('');
    });
    // Capture phase: intercept before the live-site handler in app.js.
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var email = emailInput.value.trim();
      if (!email) {
        setError('Please enter your email address.');
        emailInput.focus();
        return;
      }
      if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(email)) {
        setError('That email doesn’t look quite right. Please check and try again.');
        emailInput.focus();
        return;
      }
      setError('You’re viewing the offline preview, so the list isn’t connected here. Join on the live ÉCHO website, or follow @écho.fashion.india on Instagram.');
    }, true);
  }

  var wa = document.getElementById('shareWhatsApp');
  if (wa) wa.href = 'https://wa.me/?text=' + encodeURIComponent(SHARE_TEXT);

  function copyFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function copyMessage(done) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(SHARE_TEXT).then(function () { done(true); }).catch(function () { done(copyFallback(SHARE_TEXT)); });
    } else {
      done(copyFallback(SHARE_TEXT));
    }
  }

  // Capture phase so app.js's live-site share handler does not run offline.
  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-share]') : null;
    if (!btn) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var mode = btn.getAttribute('data-share');
    if (mode === 'native' && navigator.share) {
      navigator.share({ title: 'ÉCHO — Wear Your Own Story', text: SHARE_TEXT }).catch(function () {});
      return;
    }
    copyMessage(function (ok) {
      showToast(ok ? 'Copied the ÉCHO message — add your live link when sharing.' : 'Publish this page online to get a shareable link.');
    });
  }, true);
})();
`;

  html = html.replace('</body>', `  <script>\n${js}\n${offlinePatch}\n  </script>\n</body>`);

  fs.writeFileSync(OUT, html, 'utf8');
  const sizeKb = Math.round(Buffer.byteLength(html, 'utf8') / 1024);
  console.log(`Standalone single-file site written to: ${OUT} (${sizeKb} KB)`);
}

build();
