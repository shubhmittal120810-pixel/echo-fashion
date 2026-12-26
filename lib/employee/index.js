'use strict';

/**
 * ÉCHO Employee API + Android app download page.
 *
 * Mounted by ../server.js. All employee endpoints live under /api/employee/*,
 * the public download page under /employee-app. The customer website, waitlist
 * API and SEO routes are handled entirely by server.js and are not touched.
 */

const path = require('path');
const sec = require('./security');
const { ApiError, fail } = require('./errors');
const { loadConfig } = require('./config');
const { createStore } = require('./store');
const { hasPermission } = require('./permissions');
const { createDownloadPage } = require('./download-page');
const authRoutes = require('./routes/auth');
const attendanceRoutes = require('./routes/attendance');
const inventoryRoutes = require('./routes/inventory');
const orderRoutes = require('./routes/orders');
const taskRoutes = require('./routes/tasks');
const contentRoutes = require('./routes/content');

const MAX_API_BODY_BYTES = 128 * 1024;
const PASSWORD_CHANGE_ALLOWED = new Set([
  '/api/employee/auth/me',
  '/api/employee/auth/change-password',
  '/api/employee/auth/logout'
]);

function compilePath(pattern) {
  const names = [];
  const source = pattern.replace(/:[A-Za-z]+/g, (match) => {
    names.push(match.slice(1));
    return '([^/]+)';
  });
  return { regex: new RegExp(`^${source}$`), names };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;

    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;
      if (size > MAX_API_BODY_BYTES) {
        finished = true;
        reject(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'));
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
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        reject(new ApiError(400, 'INVALID_JSON', 'Invalid JSON body.'));
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        reject(new ApiError(400, 'INVALID_BODY', 'Request body must be a JSON object.'));
        return;
      }
      resolve(parsed);
    });

    req.on('error', () => {
      if (finished) return;
      finished = true;
      reject(new ApiError(400, 'BAD_REQUEST', 'Could not read the request body.'));
    });
  });
}

function createEmployeeApp(options) {
  const opts = options || {};
  const { sql, helpers } = opts;
  const env = opts.env || process.env;
  const mobileDir = opts.mobileDir || path.resolve(__dirname, '..', '..', 'mobile');
  const config = loadConfig(env, { mobileDir });
  const store = createStore({ sql, config });
  const downloadPage = createDownloadPage({ config, helpers });
  const { sendJson, sendText, getClientIp } = helpers;

  const app = { config, store, downloadPage, helpers, fail };

  const routes = [
    ...authRoutes(app),
    ...attendanceRoutes(app),
    ...inventoryRoutes(app),
    ...orderRoutes(app),
    ...taskRoutes(app),
    ...contentRoutes(app)
  ].map((route) => ({ ...route, ...compilePath(route.path) }));

  function shouldHandle(pathname) {
    return (
      pathname === '/employee-app' ||
      pathname === '/employee-app/' ||
      pathname.startsWith('/employee-app/') ||
      pathname === '/api/employee' ||
      pathname.startsWith('/api/employee/')
    );
  }

  async function authenticate(req) {
    const header = String(req.headers.authorization || '');
    const match = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,300})$/i.exec(header.trim());
    if (!match) {
      fail(401, 'AUTH_REQUIRED', 'Please sign in to continue.');
    }
    const tokenHash = sec.sha256Hex(match[1]);
    const row = await store.one(
      `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, e.*
       FROM ${store.tbl('sessions')} s JOIN ${store.tbl('employees')} e ON e.id = s.employee_pk
       WHERE s.token_hash = $1`,
      [tokenHash]
    );
    if (!row) {
      fail(401, 'SESSION_INVALID', 'Your session is no longer valid. Please sign in again.');
    }
    const now = Date.now();
    const expiresMs = new Date(row.expires_at).getTime();
    if (!Number.isFinite(expiresMs) || expiresMs <= now) {
      await store.q(`DELETE FROM ${store.tbl('sessions')} WHERE id = $1::uuid`, [row.session_id]);
      fail(401, 'SESSION_EXPIRED', 'Your session has expired. Please sign in again.');
    }
    if (!row.is_active) {
      await store.q(`DELETE FROM ${store.tbl('sessions')} WHERE employee_pk = $1::uuid`, [row.id]);
      fail(401, 'ACCOUNT_INACTIVE', 'Your account is deactivated. Please contact an administrator.');
    }
    const lastSeenMs = row.last_seen_at ? new Date(row.last_seen_at).getTime() : 0;
    if (!lastSeenMs || now - lastSeenMs > 5 * 60 * 1000) {
      await store.q(`UPDATE ${store.tbl('sessions')} SET last_seen_at = $1::timestamptz WHERE id = $2::uuid`, [
        new Date(now).toISOString(),
        row.session_id
      ]);
    }
    return {
      sessionId: row.session_id,
      expiresAt: sec.toIso(row.expires_at),
      employee: {
        id: row.id,
        employeeId: row.employee_id,
        name: row.name,
        email: row.email || null,
        phone: row.phone || null,
        role: row.role,
        isActive: Boolean(row.is_active),
        mustChangePassword: Boolean(row.must_change_password),
        createdAt: sec.toIso(row.created_at),
        lastLoginAt: sec.toIso(row.last_login_at),
        raw: row
      }
    };
  }

  function sendError(req, res, error) {
    if (error instanceof ApiError) {
      const headers = {};
      if (error.status === 429 && error.details && error.details.retryAfter) {
        headers['Retry-After'] = String(error.details.retryAfter);
      }
      if (error.status === 401) headers['WWW-Authenticate'] = 'Bearer';
      const payload = { success: false, error: error.message, code: error.code };
      if (error.details) payload.details = error.details;
      sendJson(req, res, error.status, payload, headers);
      return;
    }
    console.error('[echo-employee] Unhandled API error:', error && error.stack ? error.stack : error);
    sendJson(req, res, 500, {
      success: false,
      error: 'Something went wrong on our side. Please try again shortly.',
      code: 'INTERNAL_ERROR'
    });
  }

  async function handleApi(req, res, method, url) {
    const pathname = url.pathname;
    const pathMatches = routes.filter((r) => r.regex.test(pathname));
    if (!pathMatches.length) {
      sendJson(req, res, 404, { success: false, error: 'API route not found.', code: 'NOT_FOUND' });
      return;
    }
    const route = pathMatches.find((r) => r.method === method || (method === 'HEAD' && r.method === 'GET'));
    if (!route) {
      const allowed = [...new Set(pathMatches.map((r) => r.method))];
      if (allowed.includes('GET')) allowed.push('HEAD');
      res.setHeader('Allow', allowed.join(', '));
      sendJson(req, res, 405, { success: false, error: 'Method not allowed.', code: 'METHOD_NOT_ALLOWED' }, { Allow: allowed.join(', ') });
      return;
    }

    try {
      if (!sql) {
        fail(503, 'EMPLOYEE_DB_NOT_CONFIGURED', 'Employee services are not configured yet. Please try again later.');
      }
      await store.ready();

      const match = route.regex.exec(pathname);
      const params = {};
      route.names.forEach((name, index) => {
        params[name] = decodeURIComponent(match[index + 1]);
      });
      const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readJsonBody(req) : {};

      let auth = null;
      if (!route.public) {
        auth = await authenticate(req);
        if (route.permission && !hasPermission(auth.employee.role, route.permission)) {
          fail(403, 'FORBIDDEN', 'You do not have permission to use this feature.');
        }
        if (auth.employee.mustChangePassword && !PASSWORD_CHANGE_ALLOWED.has(pathname)) {
          fail(403, 'PASSWORD_CHANGE_REQUIRED', 'Please set a new password before continuing.');
        }
      }

      const result = await route.handler({
        req,
        res,
        params,
        query: url.searchParams,
        body,
        auth,
        ip: getClientIp ? getClientIp(req) : 'unknown'
      });

      if (result && typeof result === 'object' && Object.prototype.hasOwnProperty.call(result, 'body')) {
        const status = result.status || 200;
        sendJson(req, res, status, result.body, result.headers || {});
      } else {
        sendJson(req, res, 200, { success: true });
      }
    } catch (err) {
      if (!(err instanceof ApiError)) {
        console.error(`[echo-employee] ${method} ${pathname} failed:`, err && err.stack ? err.stack : err);
        sendError(req, res, err);
      } else {
        sendError(req, res, err);
      }
    }
  }

  async function handleDownload(req, res, method, pathname) {
    const allowed = method === 'GET' || method === 'HEAD';
    const notAllowed = () => sendText(req, res, 405, 'Method not allowed.', { Allow: 'GET, HEAD' });
    try {
      if (pathname === '/employee-app' || pathname === '/employee-app/' || pathname === '/employee-app/index.html') {
        if (!allowed) return notAllowed();
        await downloadPage.handlePage(req, res);
        return;
      }
      if (pathname === '/employee-app/qr.png') {
        if (!allowed) return notAllowed();
        await downloadPage.handleQrPng(req, res);
        return;
      }
      if (pathname === '/employee-app/qr.svg') {
        if (!allowed) return notAllowed();
        await downloadPage.handleQrSvg(req, res);
        return;
      }
      if (pathname === '/employee-app/download' || pathname === '/employee-app.apk') {
        if (!allowed) return notAllowed();
        downloadPage.handleDownload(req, res);
        return;
      }
      sendText(req, res, 404, 'Not found.');
    } catch (err) {
      console.error('[echo-employee] download route failed:', err && err.message ? err.message : err);
      if (!res.headersSent) sendText(req, res, 500, 'Something went wrong. Please try again shortly.');
      else {
        try { res.end(); } catch (e) { /* ignore */ }
      }
    }
  }

  async function handle(req, res) {
    const method = (req.method || 'GET').toUpperCase();
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch (err) {
      sendText(req, res, 400, 'Bad request.');
      return;
    }
    const pathname = url.pathname;
    if (pathname === '/api/employee' || pathname.startsWith('/api/employee/')) {
      await handleApi(req, res, method, url);
      return;
    }
    await handleDownload(req, res, method, pathname);
  }

  return {
    handle,
    shouldHandle,
    config,
    store,
    routes
  };
}

module.exports = { createEmployeeApp };
