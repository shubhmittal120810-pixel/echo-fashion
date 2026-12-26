'use strict';

/**
 * End-to-end integration tests for the ÉCHO Employee API.
 *
 * These tests run against a real PostgreSQL database (Neon) inside an isolated,
 * temporary schema that is dropped afterwards. Nothing in `public` is touched.
 *
 *   $env:ECHO_TEST_DATABASE_URL = "<neon branch or dev connection string>"
 *   npm test
 *
 * When no database URL is configured the suite is skipped so the existing
 * zero-database customer-site tests still pass in any environment.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const DB_URL = String(process.env.ECHO_TEST_DATABASE_URL || process.env.DATABASE_URL || '').trim();
const SCHEMA = `echo_test_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
const APK_URL = 'https://github.com/shubhmittal120810-pixel/echo-fashion/releases/latest/download/echo-employee.apk';

if (!DB_URL) {
  test('employee API integration tests', { skip: 'Set ECHO_TEST_DATABASE_URL (or DATABASE_URL) to run the employee API integration suite.' }, () => {});
} else {
  process.env.DATABASE_URL = DB_URL;
  process.env.ECHO_DB_SCHEMA = SCHEMA;
  process.env.ECHO_OWNER_ID = 'OWNER-TEST';
  process.env.ECHO_OWNER_PASSWORD = 'OwnerTemp123';
  process.env.ECHO_OWNER_NAME = 'Test Owner';
  process.env.PUBLIC_URL = 'https://echo-fashion.onrender.com';
  process.env.ECHO_APK_URL = APK_URL;
  delete process.env.ECHO_APK_SIZE_BYTES;
  delete process.env.ECHO_APK_SHA256;
  delete process.env.ECHO_APK_UPDATED_AT;

  const { createServer } = require('../server.js');
  const sec = require('../lib/employee/security');
  const { neon } = require('@neondatabase/serverless');

  let server;
  let base;
  let sqlClient;

  const state = {};

  function istDate(offsetDays) {
    const now = new Date(Date.now() + 330 * 60000);
    const baseDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + (offsetDays || 0)));
    return baseDate.toISOString().slice(0, 10);
  }

  async function api(method, path, options) {
    const opts = options || {};
    const headers = { Accept: 'application/json' };
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    let body;
    if (opts.rawBody !== undefined) {
      body = opts.rawBody;
      headers['Content-Type'] = 'application/json';
    } else if (opts.body !== undefined) {
      body = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${base}${path}`, { method, headers, body, redirect: 'manual' });
    const type = res.headers.get('content-type') || '';
    let data = null;
    if (type.includes('application/json')) data = await res.json();
    else data = await res.text();
    return { status: res.status, data, headers: res.headers };
  }

  function expectOk(result, label) {
    assert.ok(
      result.status >= 200 && result.status < 300,
      `${label || 'request'} failed with ${result.status}: ${JSON.stringify(result.data)}`
    );
    return result.data;
  }

  async function login(employeeId, password) {
    return api('POST', '/api/employee/auth/login', { body: { employeeId, password } });
  }

  async function onboard(employeeId, initialPassword, newPassword) {
    const loginRes = await login(employeeId, initialPassword);
    const loginData = expectOk(loginRes, `login ${employeeId}`);
    assert.equal(loginData.employee.mustChangePassword, true, `${employeeId} must be forced to change password`);
    const blocked = await api('GET', '/api/employee/dashboard', { token: loginData.token });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'PASSWORD_CHANGE_REQUIRED');
    const changed = await api('POST', '/api/employee/auth/change-password', {
      token: loginData.token,
      body: { currentPassword: initialPassword, newPassword }
    });
    expectOk(changed, `password change ${employeeId}`);
    assert.equal(changed.data.employee.mustChangePassword, false);
    return { employee: changed.data.employee, token: loginData.token, password: newPassword, initialPassword };
  }

  test.before(async () => {
    sqlClient = neon(DB_URL);
    server = createServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  test.after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (sqlClient) {
      try {
        await sqlClient.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`, []);
      } catch (err) {
        console.error('Could not drop test schema:', err.message);
      }
    }
  });

  /* ------------------------------------------------------------------ */
  test('existing customer website, waitlist API and SEO routes are preserved', async () => {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.ok(html.includes('Wear Your Own Story'));
    assert.ok(html.includes('id="opening"'));
    assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);

    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const waitlistGet = await api('GET', '/api/waitlist');
    assert.equal(waitlistGet.status, 405);

    const css = await fetch(`${base}/assets/css/style.css`);
    assert.equal(css.status, 200);
    const robots = await fetch(`${base}/robots.txt`);
    assert.equal(robots.status, 200);
    const downloadCss = await fetch(`${base}/employee-app.css`);
    assert.equal(downloadCss.status, 200);
    assert.match(downloadCss.headers.get('content-type'), /text\/css/);
  });

  /* ------------------------------------------------------------------ */
  test('admin download page, QR image and stable APK redirect are real and consistent', async () => {
    const page = await fetch(`${base}/employee-app`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.match(page.headers.get('x-robots-tag') || '', /noindex/);
    const html = await page.text();
    assert.ok(html.includes('ÉCHO'));
    assert.ok(html.includes('Download Android App'));
    assert.ok(html.includes('/employee-app/qr.png'));
    assert.ok(html.includes('https://echo-fashion.onrender.com/employee-app'));
    assert.ok(html.includes('Version 1.0.0'));
    assert.ok(html.includes(APK_URL));

    const qr = await fetch(`${base}/employee-app/qr.png`);
    assert.equal(qr.status, 200);
    assert.equal(qr.headers.get('content-type'), 'image/png');
    const png = Buffer.from(await qr.arrayBuffer());
    assert.ok(png.length > 2000);
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);

    const svg = await fetch(`${base}/employee-app/qr.svg`);
    assert.equal(svg.status, 200);
    assert.match(svg.headers.get('content-type'), /image\/svg\+xml/);
    assert.ok((await svg.text()).includes('<svg'));

    const redirect = await fetch(`${base}/employee-app/download`, { redirect: 'manual' });
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.get('location'), APK_URL);

    const head = await fetch(`${base}/employee-app`, { method: 'HEAD' });
    assert.equal(head.status, 200);
  });

  /* ------------------------------------------------------------------ */
  test('authentication guards, method checks and validation errors', async () => {
    const noAuth = await api('GET', '/api/employee/dashboard');
    assert.equal(noAuth.status, 401);
    assert.equal(noAuth.data.code, 'AUTH_REQUIRED');

    const badToken = await api('GET', '/api/employee/auth/me', { token: 'x'.repeat(43) });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.data.code, 'SESSION_INVALID');

    const notFound = await api('GET', '/api/employee/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.code, 'NOT_FOUND');

    const badMethod = await api('DELETE', '/api/employee/auth/me');
    assert.equal(badMethod.status, 405);
    assert.match(badMethod.headers.get('allow') || '', /GET/);

    const badJson = await api('POST', '/api/employee/auth/login', { rawBody: '{"employeeId": ' });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.data.code, 'INVALID_JSON');

    const arrayBody = await api('POST', '/api/employee/auth/login', { rawBody: '[]' });
    assert.equal(arrayBody.status, 400);
    assert.equal(arrayBody.data.code, 'INVALID_BODY');

    const missing = await api('POST', '/api/employee/auth/login', { body: {} });
    assert.equal(missing.status, 400);
    assert.equal(missing.data.code, 'VALIDATION_ERROR');

    const unknown = await login('NOBODY-99', 'Whatever123');
    assert.equal(unknown.status, 401);
    assert.equal(unknown.data.code, 'INVALID_CREDENTIALS');

    const huge = await api('POST', '/api/employee/auth/login', { rawBody: JSON.stringify({ blob: 'x'.repeat(140 * 1024) }) });
    assert.equal(huge.status, 413);
  });

  /* ------------------------------------------------------------------ */
  test('owner is bootstrapped from environment and forced to choose a new password', async () => {
    const first = await login('owner-test', 'OwnerTemp123');
    const data = expectOk(first, 'owner first login');
    assert.equal(data.employee.employeeId, 'OWNER-TEST');
    assert.equal(data.employee.role, 'owner');
    assert.equal(data.employee.mustChangePassword, true);
    assert.ok(data.permissions.includes('employees.manage'));
    assert.ok(data.permissions.includes('announcements.publish'));
    assert.equal(typeof data.token, 'string');
    assert.ok(data.token.length >= 40);

    const blocked = await api('GET', '/api/employee/dashboard', { token: data.token });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'PASSWORD_CHANGE_REQUIRED');

    const wrongCurrent = await api('POST', '/api/employee/auth/change-password', {
      token: data.token,
      body: { currentPassword: 'NotMyPassword1', newPassword: 'OwnerNewPass123' }
    });
    assert.equal(wrongCurrent.status, 400);
    assert.equal(wrongCurrent.data.code, 'INVALID_PASSWORD');

    const weak = await api('POST', '/api/employee/auth/change-password', {
      token: data.token,
      body: { currentPassword: 'OwnerTemp123', newPassword: 'short' }
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.data.code, 'WEAK_PASSWORD');

    const same = await api('POST', '/api/employee/auth/change-password', {
      token: data.token,
      body: { currentPassword: 'OwnerTemp123', newPassword: 'OwnerTemp123' }
    });
    assert.equal(same.status, 400);
    assert.equal(same.data.code, 'PASSWORD_UNCHANGED');

    const changed = await api('POST', '/api/employee/auth/change-password', {
      token: data.token,
      body: { currentPassword: 'OwnerTemp123', newPassword: 'OwnerNewPass123' }
    });
    expectOk(changed, 'owner password change');
    assert.equal(changed.data.employee.mustChangePassword, false);

    const fresh = expectOk(await login('OWNER-TEST', 'OwnerNewPass123'), 'owner fresh login');
    state.owner = { employee: fresh.employee, token: fresh.token, password: 'OwnerNewPass123' };

    const me = expectOk(await api('GET', '/api/employee/auth/me', { token: state.owner.token }), 'me');
    assert.equal(me.employee.mustChangePassword, false);
    assert.ok(me.permissions.includes('employees.view'));

    const dash = expectOk(await api('GET', '/api/employee/dashboard', { token: state.owner.token }), 'owner dashboard');
    assert.equal(dash.success, true);
    assert.equal(dash.employee.employeeId, 'OWNER-TEST');
    assert.equal(dash.workSummary.activeEmployees, 1);
    assert.equal(dash.announcement, null);
    assert.equal(dash.attendance, null);
    assert.match(dash.today, /^\d{4}-\d{2}-\d{2}$/);
  });

  /* ------------------------------------------------------------------ */
  test('owner creates employees, initial passwords are temporary, and RBAC is enforced', async () => {
    const created = {};
    const specs = [
      { employeeId: 'MGR-001', name: 'Meera Manager', role: 'manager', password: 'ManagerInit123', email: 'meera@example.com' },
      { employeeId: 'SALES-001', name: 'Sana Sales', role: 'sales', email: 'sana@example.com', phone: '+919876500001' },
      { employeeId: 'INV-001', name: 'Ishan Inventory', role: 'inventory' }
    ];
    for (const spec of specs) {
      const res = await api('POST', '/api/employee/admin/employees', { token: state.owner.token, body: spec });
      const body = expectOk(res, `create ${spec.employeeId}`);
      assert.equal(res.status, 201);
      assert.equal(body.employee.employeeId, spec.employeeId);
      assert.equal(body.employee.isActive, true);
      assert.equal(body.employee.mustChangePassword, true);
      if (spec.password) assert.equal(body.temporaryPassword, null);
      else assert.ok(typeof body.temporaryPassword === 'string' && body.temporaryPassword.length >= 10);
      created[spec.employeeId] = { employee: body.employee, initialPassword: spec.password || body.temporaryPassword };
    }

    const dup = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'SALES-001', name: 'Duplicate', role: 'sales' }
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.code, 'EMPLOYEE_EXISTS');

    const weak = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'BAD-001', name: 'Weak Pass', role: 'sales', password: 'abc' }
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.data.code, 'WEAK_PASSWORD');

    const badRole = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'BAD-002', name: 'Bad Role', role: 'intern' }
    });
    assert.equal(badRole.status, 400);

    const badId = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'x', name: 'Bad ID', role: 'sales' }
    });
    assert.equal(badId.status, 400);

    state.manager = await onboard('MGR-001', created['MGR-001'].initialPassword, 'ManagerPass123');
    state.sales = await onboard('SALES-001', created['SALES-001'].initialPassword, 'SalesPass123');
    state.inventory = await onboard('INV-001', created['INV-001'].initialPassword, 'InventoryPass123');
    assert.equal(state.manager.employee.id, created['MGR-001'].employee.id);
    assert.equal(state.sales.employee.id, created['SALES-001'].employee.id);
    assert.equal(state.inventory.employee.roleLabel, 'Inventory Employee');

    // Permission matrix checks.
    const cases = [
      ['GET', '/api/employee/admin/employees', state.manager.token, 200],
      ['GET', '/api/employee/admin/employees', state.sales.token, 403],
      ['GET', '/api/employee/admin/employees', state.inventory.token, 403],
      ['GET', '/api/employee/orders', state.inventory.token, 403],
      ['GET', '/api/employee/inventory/products', state.sales.token, 403],
      ['GET', '/api/employee/inventory/products', state.inventory.token, 200],
      ['GET', '/api/employee/inventory/products', state.manager.token, 200],
      ['GET', '/api/employee/attendance/team', state.sales.token, 403],
      ['GET', '/api/employee/attendance/team', state.manager.token, 200],
      ['GET', '/api/employee/leave/team', state.sales.token, 403],
      ['GET', '/api/employee/leave/team', state.manager.token, 200],
      ['POST', '/api/employee/tasks', state.sales.token, 403],
      ['POST', '/api/employee/tasks', state.inventory.token, 403],
      ['GET', '/api/employee/tasks?scope=all', state.sales.token, 403],
      ['POST', '/api/employee/orders', state.inventory.token, 403],
      ['GET', '/api/employee/admin/overview', state.sales.token, 403],
      ['GET', '/api/employee/admin/activity', state.sales.token, 403],
      ['GET', '/api/employee/app/release', state.sales.token, 403],
      ['GET', '/api/employee/app/release', state.manager.token, 200]
    ];
    for (const [method, path, token, expected] of cases) {
      const res = await api(method, path, { token, ...(method === 'POST' ? { body: {} } : {}) });
      assert.equal(res.status, expected, `${method} ${path} should return ${expected}, got ${res.status} ${JSON.stringify(res.data)}`);
    }

    const release = expectOk(await api('GET', '/api/employee/app/release', { token: state.owner.token }), 'app release');
    assert.equal(release.release.downloadUrl, APK_URL);
    assert.equal(release.release.version, '1.0.0');
    assert.equal(release.release.qrUrl, 'https://echo-fashion.onrender.com/employee-app/qr.png');
    assert.ok(release.release.installSteps.length >= 4);

    // Self-protection guards.
    const selfDeactivate = await api('PATCH', `/api/employee/admin/employees/${state.owner.employee.id}`, {
      token: state.owner.token,
      body: { isActive: false }
    });
    assert.equal(selfDeactivate.status, 400);
    assert.equal(selfDeactivate.data.code, 'SELF_ACTION');

    const selfRole = await api('PATCH', `/api/employee/admin/employees/${state.owner.employee.id}`, {
      token: state.owner.token,
      body: { role: 'manager' }
    });
    assert.equal(selfRole.status, 400);
    assert.equal(selfRole.data.code, 'SELF_ACTION');

    // Role changes revoke the target's sessions immediately.
    const promote = expectOk(
      await api('PATCH', `/api/employee/admin/employees/${state.sales.employee.id}`, {
        token: state.owner.token,
        body: { role: 'manager' }
      }),
      'promote sales'
    );
    assert.equal(promote.employee.role, 'manager');
    const revoked = await api('GET', '/api/employee/auth/me', { token: state.sales.token });
    assert.equal(revoked.status, 401);
    expectOk(
      await api('PATCH', `/api/employee/admin/employees/${state.sales.employee.id}`, {
        token: state.owner.token,
        body: { role: 'sales' }
      }),
      'demote back to sales'
    );
    // The role change notification is waiting; sign in again.
    const relogin = expectOk(await login('SALES-001', 'SalesPass123'), 'sales relogin');
    assert.equal(relogin.employee.role, 'sales');
    assert.equal(relogin.employee.mustChangePassword, false);
    state.sales.token = relogin.token;

    const list = expectOk(await api('GET', '/api/employee/admin/employees?search=sales', { token: state.owner.token }), 'employee search');
    assert.equal(list.employees.length, 1);
    assert.equal(list.employees[0].employeeId, 'SALES-001');
    assert.equal(list.summary.total, 4);
    assert.equal(list.summary.active, 4);
  });

  /* ------------------------------------------------------------------ */
  test('attendance: clock in/out, history, lateness rules and team view', async () => {
    // Pure lateness rule checks (shift start 10:00, grace 10 minutes).
    const at = (hhmm) => new Date(`2026-12-26T${hhmm}:00+05:30`).toISOString();
    assert.deepEqual(sec.computeLateness(at('10:05'), '10:00', 10), { isLate: false, lateMinutes: 0 });
    assert.deepEqual(sec.computeLateness(at('10:10'), '10:00', 10), { isLate: false, lateMinutes: 0 });
    assert.deepEqual(sec.computeLateness(at('10:11'), '10:00', 10), { isLate: true, lateMinutes: 11 });
    assert.deepEqual(sec.computeLateness(at('09:45'), '10:00', 10), { isLate: false, lateMinutes: 0 });

    const clockOutFirst = await api('POST', '/api/employee/attendance/clock-out', { token: state.sales.token });
    assert.equal(clockOutFirst.status, 409);
    assert.equal(clockOutFirst.data.code, 'NOT_CLOCKED_IN');

    const clockIn = await api('POST', '/api/employee/attendance/clock-in', { token: state.inventory.token });
    assert.equal(clockIn.status, 201);
    assert.equal(clockIn.data.attendance.date, istDate(0));
    assert.equal(clockIn.data.attendance.clockOutAt, null);
    assert.equal(clockIn.data.attendance.status, 'working');
    assert.equal(clockIn.data.attendance.isWorking, true);
    assert.equal(typeof clockIn.data.attendance.isLate, 'boolean');

    const again = await api('POST', '/api/employee/attendance/clock-in', { token: state.inventory.token });
    assert.equal(again.status, 409);
    assert.equal(again.data.code, 'ALREADY_CLOCKED_IN');

    const out = await api('POST', '/api/employee/attendance/clock-out', { token: state.inventory.token });
    expectOk(out, 'clock out');
    assert.ok(out.data.attendance.clockOutAt);
    assert.ok(['present', 'late'].includes(out.data.attendance.status));
    assert.ok(out.data.attendance.workedMinutes >= 0);

    const outAgain = await api('POST', '/api/employee/attendance/clock-out', { token: state.inventory.token });
    assert.equal(outAgain.status, 409);
    assert.equal(outAgain.data.code, 'ALREADY_CLOCKED_OUT');

    const today = expectOk(await api('GET', '/api/employee/attendance/today', { token: state.inventory.token }), 'today');
    assert.ok(today.attendance.clockOutAt);
    assert.equal(today.shiftStart, '10:00');

    const month = istDate(0).slice(0, 7);
    const summary = expectOk(
      await api('GET', `/api/employee/attendance/summary?month=${month}`, { token: state.inventory.token }),
      'summary'
    );
    assert.equal(summary.presentDays, 1);
    assert.equal(summary.completedDays, 1);
    assert.equal(summary.records.length, 1);
    assert.equal(summary.leaveDays, 0);
    assert.ok(summary.workingDaysElapsed >= 1);

    const badMonth = await api('GET', '/api/employee/attendance/summary?month=2026-13', { token: state.inventory.token });
    assert.equal(badMonth.status, 400);

    const team = expectOk(await api('GET', '/api/employee/attendance/team', { token: state.manager.token }), 'team attendance');
    assert.equal(team.summary.totalEmployees, 4);
    assert.ok(team.summary.present >= 1);
    const invRow = team.employees.find((e) => e.employee.employeeId === 'INV-001');
    assert.ok(invRow.attendance);
    const salesRow = team.employees.find((e) => e.employee.employeeId === 'SALES-001');
    assert.equal(salesRow.status, 'absent');

    const records = expectOk(
      await api('GET', `/api/employee/attendance/records?employeeId=${state.inventory.employee.id}&month=${month}`, {
        token: state.manager.token
      }),
      'employee attendance records'
    );
    assert.equal(records.employee.employeeId, 'INV-001');
    assert.equal(records.presentDays, 1);
  });

  /* ------------------------------------------------------------------ */
  test('leave requests: apply, overlap protection, manager approval and cancellation', async () => {
    const start = istDate(2);
    const end = istDate(3);
    const applied = await api('POST', '/api/employee/leave', {
      token: state.sales.token,
      body: { leaveType: 'casual', startDate: start, endDate: end, reason: 'Family function out of town' }
    });
    assert.equal(applied.status, 201);
    const leave = applied.data.request;
    assert.equal(leave.status, 'pending');
    assert.equal(leave.days, 2);
    assert.equal(leave.startDate, start);

    const overlap = await api('POST', '/api/employee/leave', {
      token: state.sales.token,
      body: { leaveType: 'sick', startDate: end, endDate: istDate(4), reason: 'Overlapping request test' }
    });
    assert.equal(overlap.status, 409);
    assert.equal(overlap.data.code, 'LEAVE_OVERLAP');

    const past = await api('POST', '/api/employee/leave', {
      token: state.sales.token,
      body: { leaveType: 'casual', startDate: istDate(-2), endDate: istDate(-1), reason: 'Too late to ask' }
    });
    assert.equal(past.status, 400);

    const reversed = await api('POST', '/api/employee/leave', {
      token: state.sales.token,
      body: { leaveType: 'casual', startDate: istDate(5), endDate: istDate(4), reason: 'Wrong order of dates' }
    });
    assert.equal(reversed.status, 400);

    const pending = expectOk(await api('GET', '/api/employee/leave/team?status=pending', { token: state.manager.token }), 'team leave');
    assert.ok(pending.requests.some((r) => r.id === leave.id && r.employee.employeeId === 'SALES-001'));
    assert.ok(pending.summary.pending >= 1);

    const salesDecision = await api('POST', `/api/employee/leave/${leave.id}/decision`, {
      token: state.sales.token,
      body: { decision: 'approved' }
    });
    assert.equal(salesDecision.status, 403);

    const approved = expectOk(
      await api('POST', `/api/employee/leave/${leave.id}/decision`, {
        token: state.manager.token,
        body: { decision: 'approved', note: 'Approved — enjoy the function' }
      }),
      'approve leave'
    );
    assert.equal(approved.request.status, 'approved');
    assert.equal(approved.request.reviewerName, 'Meera Manager');
    assert.equal(approved.request.reviewNote, 'Approved — enjoy the function');

    const twice = await api('POST', `/api/employee/leave/${leave.id}/decision`, {
      token: state.manager.token,
      body: { decision: 'rejected' }
    });
    assert.equal(twice.status, 409);
    assert.equal(twice.data.code, 'ALREADY_REVIEWED');

    const cancelApproved = await api('POST', `/api/employee/leave/${leave.id}/cancel`, { token: state.sales.token });
    assert.equal(cancelApproved.status, 409);

    const second = expectOk(
      await api('POST', '/api/employee/leave', {
        token: state.sales.token,
        body: { leaveType: 'earned', startDate: istDate(10), endDate: istDate(10), reason: 'Personal errand' }
      }),
      'second leave'
    );
    const cancelled = expectOk(await api('POST', `/api/employee/leave/${second.request.id}/cancel`, { token: state.sales.token }), 'cancel leave');
    assert.equal(cancelled.request.status, 'cancelled');

    const otherCancel = await api('POST', `/api/employee/leave/${leave.id}/cancel`, { token: state.owner.token });
    assert.ok([403, 404].includes(otherCancel.status));

    const own = expectOk(
      await api('POST', '/api/employee/leave', {
        token: state.manager.token,
        body: { leaveType: 'casual', startDate: istDate(12), endDate: istDate(12), reason: 'Personal day' }
      }),
      'manager own leave'
    );
    const selfApprove = await api('POST', `/api/employee/leave/${own.request.id}/decision`, {
      token: state.manager.token,
      body: { decision: 'approved' }
    });
    assert.equal(selfApprove.status, 403);
    assert.equal(selfApprove.data.code, 'SELF_APPROVAL');
    const ownerApproves = expectOk(
      await api('POST', `/api/employee/leave/${own.request.id}/decision`, {
        token: state.owner.token,
        body: { decision: 'approved' }
      }),
      'owner approves manager leave'
    );
    assert.equal(ownerApproves.request.status, 'approved');

    const mine = expectOk(await api('GET', '/api/employee/leave/mine', { token: state.sales.token }), 'my leaves');
    assert.equal(mine.requests.length, 2);
    assert.equal(mine.requests.find((r) => r.id === leave.id).status, 'approved');

    const notes = expectOk(await api('GET', '/api/employee/notifications?limit=50', { token: state.sales.token }), 'sales notifications');
    assert.ok(notes.notifications.some((n) => n.type === 'leave' && /approved/i.test(n.title)));
  });

  /* ------------------------------------------------------------------ */
  test('inventory: catalog, stock requests, approvals, damage reports and direct adjustment', async () => {
    const empty = expectOk(await api('GET', '/api/employee/inventory/products', { token: state.inventory.token }), 'empty catalog');
    assert.deepEqual(empty.products, []);
    assert.equal(empty.summary.totalProducts, 0);

    const invCreate = await api('POST', '/api/employee/inventory/products', {
      token: state.inventory.token,
      body: { sku: 'NOPE-1', name: 'Not allowed', price: 10, variants: [{ size: 'M', color: 'Black', stock: 1 }] }
    });
    assert.equal(invCreate.status, 403);

    const noVariants = await api('POST', '/api/employee/inventory/products', {
      token: state.owner.token,
      body: { sku: 'EMPTY-1', name: 'No variants', price: 100, variants: [] }
    });
    assert.equal(noVariants.status, 400);

    const created = await api('POST', '/api/employee/inventory/products', {
      token: state.owner.token,
      body: {
        sku: 'echo-tee-001',
        name: 'Signature Tee',
        category: 'T-Shirts',
        description: 'Heavyweight cotton tee with tonal ÉCHO embroidery.',
        price: 1499.5,
        lowStockThreshold: 3,
        variants: [
          { size: 'S', color: 'Black', colorHex: '#0B0B0C', stock: 4 },
          { size: 'M', color: 'Black', colorHex: '#0B0B0C', stock: 2 },
          { size: 'M', color: 'Ivory', colorHex: '#F4EFE6', stock: 5 }
        ]
      }
    });
    assert.equal(created.status, 201);
    const product = created.data.product;
    state.product = product;
    assert.equal(product.sku, 'ECHO-TEE-001');
    assert.equal(product.totalStock, 11);
    assert.equal(product.stockStatus, 'low_stock');
    assert.equal(product.price, 1499.5);
    assert.ok(product.sizes.includes('S') && product.sizes.includes('M'));
    assert.equal(product.colors.length, 2);
    state.variantMBlack = product.variants.find((v) => v.size === 'M' && v.color === 'Black');
    state.variantMIvory = product.variants.find((v) => v.size === 'M' && v.color === 'Ivory');

    const dupSku = await api('POST', '/api/employee/inventory/products', {
      token: state.owner.token,
      body: { sku: 'ECHO-TEE-001', name: 'Duplicate SKU', price: 100, variants: [{ size: 'M', color: 'Black', stock: 1 }] }
    });
    assert.equal(dupSku.status, 409);

    const badStock = await api('POST', '/api/employee/inventory/products', {
      token: state.owner.token,
      body: { sku: 'BAD-STOCK', name: 'Bad stock', price: 100, variants: [{ size: 'M', color: 'Black', stock: -1 }] }
    });
    assert.equal(badStock.status, 400);

    const added = await api('POST', `/api/employee/inventory/products/${product.id}/variants`, {
      token: state.manager.token,
      body: { size: 'L', color: 'Black', colorHex: '#0B0B0C', stock: 0 }
    });
    assert.equal(added.status, 201);
    assert.equal(added.data.product.variants.length, 4);
    const dupVariant = await api('POST', `/api/employee/inventory/products/${product.id}/variants`, {
      token: state.manager.token,
      body: { size: 'L', color: 'Black', stock: 3 }
    });
    assert.equal(dupVariant.status, 409);

    const search = expectOk(await api('GET', '/api/employee/inventory/products?search=ivory', { token: state.inventory.token }), 'search');
    assert.equal(search.products.length, 1);
    assert.equal(search.products[0].id, product.id);
    assert.equal(search.summary.totalProducts, 1);
    assert.equal(search.summary.lowStockProducts, 1);

    const filtered = expectOk(await api('GET', '/api/employee/inventory/products?category=t-shirts&status=out_of_stock', { token: state.inventory.token }), 'filter');
    assert.equal(filtered.products.length, 0);

    const detail = expectOk(await api('GET', `/api/employee/inventory/products/${product.id}`, { token: state.inventory.token }), 'detail');
    assert.equal(detail.product.totalStock, 11);

    // Stock update request: inventory employee asks, manager approves.
    const req1 = await api('POST', '/api/employee/inventory/stock-requests', {
      token: state.inventory.token,
      body: { variantId: state.variantMBlack.id, requestedStock: 12, reason: 'New delivery received from warehouse' }
    });
    assert.equal(req1.status, 201);
    assert.equal(req1.data.request.status, 'pending');
    assert.equal(req1.data.request.currentStock, 2);
    state.stockRequest1 = req1.data.request;

    const dupReq = await api('POST', '/api/employee/inventory/stock-requests', {
      token: state.inventory.token,
      body: { variantId: state.variantMBlack.id, requestedStock: 15, reason: 'Second request for the same variant' }
    });
    assert.equal(dupReq.status, 409);
    assert.equal(dupReq.data.code, 'DUPLICATE_REQUEST');

    const noChange = await api('POST', '/api/employee/inventory/stock-requests', {
      token: state.manager.token,
      body: { variantId: state.variantMIvory.id, requestedStock: 5, reason: 'Same stock level request' }
    });
    assert.equal(noChange.status, 409);
    assert.equal(noChange.data.code, 'NO_CHANGE');

    const selfApproveStock = await api('POST', `/api/employee/inventory/stock-requests/${req1.data.request.id}/decision`, {
      token: state.inventory.token,
      body: { decision: 'approved' }
    });
    assert.equal(selfApproveStock.status, 403);

    const managerQueue = expectOk(await api('GET', '/api/employee/inventory/stock-requests?status=pending', { token: state.manager.token }), 'stock queue');
    const queued = managerQueue.requests.find((r) => r.id === req1.data.request.id);
    assert.ok(queued && queued.canReview === true);
    assert.equal(queued.requestedBy.employeeId, 'INV-001');

    const approved = expectOk(
      await api('POST', `/api/employee/inventory/stock-requests/${req1.data.request.id}/decision`, {
        token: state.manager.token,
        body: { decision: 'approved', note: 'Counted at receiving bay' }
      }),
      'approve stock request'
    );
    assert.equal(approved.request.status, 'approved');
    assert.equal(approved.request.currentVariantStock, 12);
    const afterApproval = expectOk(await api('GET', `/api/employee/inventory/products/${product.id}`, { token: state.inventory.token }), 'detail after approval');
    assert.equal(afterApproval.product.variants.find((v) => v.id === state.variantMBlack.id).stock, 12);

    // Manager cannot approve their own stock request.
    const mgrReq = expectOk(
      await api('POST', '/api/employee/inventory/stock-requests', {
        token: state.manager.token,
        body: { variantId: state.variantMIvory.id, requestedStock: 8, reason: 'Stockroom recount' }
      }),
      'manager stock request'
    );
    const selfMgr = await api('POST', `/api/employee/inventory/stock-requests/${mgrReq.request.id}/decision`, {
      token: state.manager.token,
      body: { decision: 'approved' }
    });
    assert.equal(selfMgr.status, 403);
    assert.equal(selfMgr.data.code, 'SELF_APPROVAL');
    expectOk(
      await api('POST', `/api/employee/inventory/stock-requests/${mgrReq.request.id}/decision`, {
        token: state.owner.token,
        body: { decision: 'approved' }
      }),
      'owner approves manager request'
    );

    // Damage reports.
    const tooMany = await api('POST', '/api/employee/inventory/damage-reports', {
      token: state.inventory.token,
      body: { variantId: state.variantMBlack.id, quantity: 99, reason: 'Water damage' }
    });
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.data.code, 'INSUFFICIENT_STOCK');

    const report = await api('POST', '/api/employee/inventory/damage-reports', {
      token: state.inventory.token,
      body: { variantId: state.variantMBlack.id, quantity: 2, reason: 'Fabric tear', notes: 'Found during unpacking' }
    });
    assert.equal(report.status, 201);
    assert.equal(report.data.report.status, 'pending');

    const damageQueue = expectOk(await api('GET', '/api/employee/inventory/damage-reports?status=pending', { token: state.manager.token }), 'damage queue');
    const queuedReport = damageQueue.reports.find((r) => r.id === report.data.report.id);
    assert.ok(queuedReport && queuedReport.canReview === true);

    const damageApproved = expectOk(
      await api('POST', `/api/employee/inventory/damage-reports/${report.data.report.id}/decision`, {
        token: state.manager.token,
        body: { decision: 'approved', note: 'Written off' }
      }),
      'approve damage report'
    );
    assert.equal(damageApproved.report.status, 'approved');
    assert.equal(damageApproved.report.currentVariantStock, 10);

    const twice = await api('POST', `/api/employee/inventory/damage-reports/${report.data.report.id}/decision`, {
      token: state.manager.token,
      body: { decision: 'rejected' }
    });
    assert.equal(twice.status, 409);

    const zeroStock = await api('POST', '/api/employee/inventory/damage-reports', {
      token: state.owner.token,
      body: { variantId: added.data.product.variants.find((v) => v.size === 'L').id, quantity: 1, reason: 'Lost in transit' }
    });
    assert.equal(zeroStock.status, 400);

    // Direct stock adjustment by owner/manager.
    const invAdjust = await api('PATCH', `/api/employee/inventory/variants/${state.variantMBlack.id}`, {
      token: state.inventory.token,
      body: { stock: 50, reason: 'Not allowed' }
    });
    assert.equal(invAdjust.status, 403);

    const adjusted = expectOk(
      await api('PATCH', `/api/employee/inventory/variants/${state.variantMBlack.id}`, {
        token: state.owner.token,
        body: { stock: 11, reason: 'Cycle count correction' }
      }),
      'stock adjustment'
    );
    assert.equal(adjusted.product.variants.find((v) => v.id === state.variantMBlack.id).stock, 11);

    const invNotes = expectOk(await api('GET', '/api/employee/notifications?limit=50', { token: state.inventory.token }), 'inventory notifications');
    assert.ok(invNotes.notifications.some((n) => n.type === 'inventory' && /Stock request approved/i.test(n.title)));
    assert.ok(invNotes.notifications.some((n) => n.type === 'inventory' && /Damage report approved/i.test(n.title)));

    // Inventory employees only ever see their own requests; asking for every employee's is forbidden.
    const invAll = await api('GET', '/api/employee/inventory/stock-requests?scope=all', { token: state.inventory.token });
    assert.equal(invAll.status, 403);
    const invOwn = expectOk(await api('GET', '/api/employee/inventory/stock-requests', { token: state.inventory.token }), 'inv own queue');
    assert.equal(invOwn.scope, 'mine');
    assert.ok(invOwn.requests.every((r) => r.requestedBy.employeeId === 'INV-001'));
    const invDamageAll = await api('GET', '/api/employee/inventory/damage-reports?scope=all', { token: state.inventory.token });
    assert.equal(invDamageAll.status, 403);
  });

  /* ------------------------------------------------------------------ */
  test('orders: creation, PII masking, status workflow, stock sync and statistics', async () => {
    // Sellable catalogue for order takers (sales has no inventory.view).
    const catalogForbidden = await api('GET', '/api/employee/orders/catalog', { token: state.inventory.token });
    assert.equal(catalogForbidden.status, 403);
    const catalog = expectOk(await api('GET', '/api/employee/orders/catalog', { token: state.sales.token }), 'catalog');
    assert.equal(catalog.products.length, 1);
    assert.equal(catalog.products[0].sku, 'ECHO-TEE-001');
    const catalogVariant = catalog.products[0].variants.find((v) => v.id === state.variantMBlack.id);
    assert.ok(catalogVariant);
    assert.equal(catalogVariant.stock, 11);
    assert.ok(catalog.products[0].variants.find((v) => v.size === 'L').stock === 0);

    const customer = {
      customerName: 'Aarav Sharma',
      customerPhone: '+919876543210',
      customerEmail: 'aarav.sharma@example.com',
      shippingAddress: '12 MG Road, C-Scheme',
      city: 'Jaipur',
      state: 'Rajasthan',
      pincode: '302001'
    };
    const created = await api('POST', '/api/employee/orders', {
      token: state.sales.token,
      body: {
        ...customer,
        source: 'instagram',
        paymentMethod: 'cod',
        notes: 'Gift wrap and hand-written note',
        items: [
          { variantId: state.variantMBlack.id, quantity: 2 },
          { name: 'Gift Wrap', quantity: 1, unitPrice: 99 }
        ]
      }
    });
    assert.equal(created.status, 201);
    const order = created.data.order;
    state.order1 = order;
    assert.match(order.orderNumber, /^ECHO-\d{8}-[A-Z0-9]{4}$/);
    assert.equal(order.status, 'pending');
    assert.equal(order.totalAmount, 3098);
    assert.equal(order.items.length, 2);
    assert.equal(order.items.find((i) => i.variantId === state.variantMBlack.id).unitPrice, 1499.5);
    // Sales role does not get customer PII.
    assert.equal(order.piiMasked, true);
    assert.notEqual(order.customer.name, 'Aarav Sharma');
    assert.ok(order.customer.name.includes('•'));
    assert.ok(order.customer.phone.endsWith('3210'));
    assert.ok(order.customer.phone.includes('•'));
    assert.ok(order.customer.email.includes('•'));
    assert.ok(order.customer.address.includes('hidden'));
    assert.ok(order.allowedNextStatuses.includes('confirmed'));

    // Stock decremented by 2 (11 -> 9).
    const afterOrder = expectOk(await api('GET', `/api/employee/inventory/products/${state.product.id}`, { token: state.owner.token }), 'product stock');
    assert.equal(afterOrder.product.variants.find((v) => v.id === state.variantMBlack.id).stock, 9);

    const tooMany = await api('POST', '/api/employee/orders', {
      token: state.sales.token,
      body: { ...customer, items: [{ variantId: state.variantMBlack.id, quantity: 50 }] }
    });
    assert.equal(tooMany.status, 409);
    assert.equal(tooMany.data.code, 'INSUFFICIENT_STOCK');

    const managerView = expectOk(await api('GET', `/api/employee/orders/${order.id}`, { token: state.manager.token }), 'manager detail');
    assert.equal(managerView.order.piiMasked, false);
    assert.equal(managerView.order.customer.name, 'Aarav Sharma');
    assert.equal(managerView.order.customer.phone, '+919876543210');
    assert.equal(managerView.order.customer.email, 'aarav.sharma@example.com');
    assert.equal(managerView.order.customer.address, '12 MG Road, C-Scheme');
    assert.equal(managerView.order.customer.pincode, '302001');

    const ownerView = expectOk(await api('GET', `/api/employee/orders/${order.id}`, { token: state.owner.token }), 'owner detail');
    assert.equal(ownerView.order.piiMasked, false);

    const list = expectOk(await api('GET', '/api/employee/orders?search=aarav', { token: state.sales.token }), 'sales list');
    assert.equal(list.orders.length, 1);
    assert.ok(list.orders[0].customerName.includes('•'));
    assert.equal(list.orders[0].customerEmail, undefined);
    assert.equal(list.orders[0].customerAddress, undefined);
    assert.equal(list.pagination.total, 1);

    const statsForbidden = await api('GET', '/api/employee/orders/stats', { token: state.sales.token });
    assert.equal(statsForbidden.status, 403);
    const stats = expectOk(await api('GET', '/api/employee/orders/stats', { token: state.manager.token }), 'stats');
    assert.equal(stats.stats.totalOrders, 1);
    assert.equal(stats.stats.pendingOrders, 1);
    assert.equal(stats.stats.totalValue, 3098);

    // Invalid transition.
    const skip = await api('POST', `/api/employee/orders/${order.id}/status`, {
      token: state.manager.token,
      body: { status: 'delivered' }
    });
    assert.equal(skip.status, 409);
    assert.equal(skip.data.code, 'INVALID_TRANSITION');

    // Walk through the fulfilment flow, mixing roles.
    const step = async (token, status, expectedPayment) => {
      const res = await api('POST', `/api/employee/orders/${order.id}/status`, { token, body: { status } });
      const data = expectOk(res, `status → ${status}`);
      assert.equal(data.order.status, status);
      if (expectedPayment) assert.equal(data.order.paymentStatus, expectedPayment);
      return data.order;
    };
    await step(state.sales.token, 'confirmed');
    await step(state.manager.token, 'processing');
    await step(state.sales.token, 'packed');
    await step(state.sales.token, 'shipped');
    const delivered = await step(state.sales.token, 'delivered', 'paid');
    assert.deepEqual(delivered.allowedNextStatuses, ['returned']);

    // Creator was notified about the manager's status update.
    const salesNotes = expectOk(await api('GET', '/api/employee/notifications?limit=100', { token: state.sales.token }), 'sales notes');
    assert.ok(salesNotes.notifications.some((n) => n.type === 'order' && n.title.includes(order.orderNumber) && /processing/.test(n.body)));
  });

  /* ------------------------------------------------------------------ */
  test('orders: cancellation restores stock and stats reflect every state', async () => {
    const before = expectOk(await api('GET', `/api/employee/inventory/products/${state.product.id}`, { token: state.owner.token }), 'stock before');
    const stockBefore = before.product.variants.find((v) => v.id === state.variantMBlack.id).stock;
    assert.equal(stockBefore, 9);

    const created = await api('POST', '/api/employee/orders', {
      token: state.manager.token,
      body: {
        customerName: 'Riya Verma',
        customerPhone: '9812345678',
        city: 'Delhi',
        source: 'whatsapp',
        paymentMethod: 'prepaid',
        paymentStatus: 'paid',
        items: [{ variantId: state.variantMBlack.id, quantity: 1 }]
      }
    });
    assert.equal(created.status, 201);
    const order = created.data.order;
    const afterCreate = expectOk(await api('GET', `/api/employee/inventory/products/${state.product.id}`, { token: state.owner.token }), 'stock after');
    assert.equal(afterCreate.product.variants.find((v) => v.id === state.variantMBlack.id).stock, stockBefore - 1);

    expectOk(await api('POST', `/api/employee/orders/${order.id}/status`, { token: state.manager.token, body: { status: 'confirmed' } }), 'confirm');
    const cancelled = await api('POST', `/api/employee/orders/${order.id}/status`, {
      token: state.manager.token,
      body: { status: 'cancelled', note: 'Customer changed mind' }
    });
    const cancelData = expectOk(cancelled, 'cancel order');
    assert.equal(cancelData.order.status, 'cancelled');
    assert.deepEqual(cancelData.order.allowedNextStatuses, []);

    const afterCancel = expectOk(await api('GET', `/api/employee/inventory/products/${state.product.id}`, { token: state.owner.token }), 'stock after cancel');
    assert.equal(afterCancel.product.variants.find((v) => v.id === state.variantMBlack.id).stock, stockBefore);

    const further = await api('POST', `/api/employee/orders/${order.id}/status`, { token: state.manager.token, body: { status: 'confirmed' } });
    assert.equal(further.status, 409);

    const stats = expectOk(await api('GET', '/api/employee/orders/stats', { token: state.manager.token }), 'stats');
    assert.equal(stats.stats.totalOrders, 2);
    assert.equal(stats.stats.deliveredOrders, 1);
    assert.equal(stats.stats.cancelledOrders, 1);
    assert.equal(stats.stats.openOrders, 0);
    assert.equal(stats.stats.deliveredValue, 3098);
    assert.equal(stats.stats.totalValue, 3098);

    const completed = expectOk(await api('GET', '/api/employee/orders?group=completed', { token: state.sales.token }), 'completed list');
    assert.equal(completed.orders.length, 1);
    assert.equal(completed.orders[0].status, 'delivered');
    const pending = expectOk(await api('GET', '/api/employee/orders?group=pending', { token: state.sales.token }), 'pending list');
    assert.equal(pending.orders.length, 0);
  });

  /* ------------------------------------------------------------------ */
  test('tasks: assignment, notifications, status updates and cancellation rules', async () => {
    const created = await api('POST', '/api/employee/tasks', {
      token: state.manager.token,
      body: {
        title: 'Prepare festive window display',
        description: 'Coordinate with the visual team and finish before the evening preview.',
        priority: 'high',
        dueDate: istDate(2),
        assignedTo: state.sales.employee.id
      }
    });
    assert.equal(created.status, 201);
    const task = created.data.task;
    state.task1 = task;
    assert.equal(task.status, 'pending');
    assert.equal(task.priority, 'high');
    assert.equal(task.overdue, false);
    assert.equal(task.assignedBy.employeeId, 'MGR-001');
    assert.equal(task.assignedTo.employeeId, 'SALES-001');

    const pastDue = await api('POST', '/api/employee/tasks', {
      token: state.manager.token,
      body: { title: 'Late task', priority: 'low', dueDate: istDate(-1), assignedTo: state.sales.employee.id }
    });
    assert.equal(pastDue.status, 400);

    const badAssignee = await api('POST', '/api/employee/tasks', {
      token: state.manager.token,
      body: { title: 'Nobody task', priority: 'low', assignedTo: crypto.randomUUID() }
    });
    assert.equal(badAssignee.status, 400);

    const salesNotes = expectOk(await api('GET', '/api/employee/notifications?limit=100', { token: state.sales.token }), 'task notification');
    assert.ok(salesNotes.notifications.some((n) => n.type === 'task' && n.title.includes('Prepare festive window display')));

    const mine = expectOk(await api('GET', '/api/employee/tasks?scope=mine', { token: state.sales.token }), 'my tasks');
    assert.equal(mine.tasks.length, 1);
    assert.equal(mine.summary.pending, 1);
    assert.equal(mine.summary.total, 1);

    const inventoryMine = expectOk(await api('GET', '/api/employee/tasks', { token: state.inventory.token }), 'inventory tasks');
    assert.equal(inventoryMine.tasks.length, 0);

    const peek = await api('GET', `/api/employee/tasks/${task.id}`, { token: state.inventory.token });
    assert.equal(peek.status, 404);
    expectOk(await api('GET', `/api/employee/tasks/${task.id}`, { token: state.owner.token }), 'owner can view task');

    const progress = expectOk(
      await api('PATCH', `/api/employee/tasks/${task.id}/status`, { token: state.sales.token, body: { status: 'in_progress' } }),
      'in progress'
    );
    assert.equal(progress.task.status, 'in_progress');

    const done = expectOk(
      await api('PATCH', `/api/employee/tasks/${task.id}/status`, { token: state.sales.token, body: { status: 'completed' } }),
      'completed'
    );
    assert.equal(done.task.status, 'completed');
    assert.ok(done.task.completedAt);

    const mgrNotes = expectOk(await api('GET', '/api/employee/notifications?limit=100', { token: state.manager.token }), 'manager notes');
    assert.ok(mgrNotes.notifications.some((n) => n.type === 'task' && n.title.includes('Task completed')));

    const completedFilter = expectOk(await api('GET', '/api/employee/tasks?status=completed', { token: state.sales.token }), 'completed filter');
    assert.equal(completedFilter.tasks.length, 1);
    const lowFilter = expectOk(await api('GET', '/api/employee/tasks?priority=low', { token: state.sales.token }), 'priority filter');
    assert.equal(lowFilter.tasks.length, 0);

    // Manager assigns, then cancels a task for the inventory employee.
    const second = expectOk(
      await api('POST', '/api/employee/tasks', {
        token: state.manager.token,
        body: { title: 'Reorder hangers', description: 'Count and report.', priority: 'medium', assignedTo: state.inventory.employee.id }
      }),
      'assign to inventory'
    );
    const cancelled = expectOk(
      await api('PATCH', `/api/employee/tasks/${second.task.id}/status`, { token: state.manager.token, body: { status: 'cancelled' } }),
      'cancel task'
    );
    assert.equal(cancelled.task.status, 'cancelled');
    const updateCancelled = await api('PATCH', `/api/employee/tasks/${second.task.id}/status`, {
      token: state.inventory.token,
      body: { status: 'in_progress' }
    });
    assert.equal(updateCancelled.status, 409);
    assert.equal(updateCancelled.data.code, 'TASK_CANCELLED');
    const invNotes = expectOk(await api('GET', '/api/employee/notifications?limit=100', { token: state.inventory.token }), 'inventory notes');
    assert.ok(invNotes.notifications.some((n) => n.type === 'task' && n.title.includes('Task cancelled')));

    // Employees can never cancel tasks.
    const third = expectOk(
      await api('POST', '/api/employee/tasks', {
        token: state.owner.token,
        body: { title: 'Steam new arrivals', priority: 'low', assignedTo: state.sales.employee.id }
      }),
      'assign to sales'
    );
    const salesCancel = await api('PATCH', `/api/employee/tasks/${third.task.id}/status`, { token: state.sales.token, body: { status: 'cancelled' } });
    assert.equal(salesCancel.status, 403);

    const all = expectOk(await api('GET', '/api/employee/tasks?scope=all', { token: state.manager.token }), 'all tasks');
    assert.equal(all.tasks.length, 3);
  });

  /* ------------------------------------------------------------------ */
  test('announcements and in-app notifications', async () => {
    const forbidden = await api('POST', '/api/employee/announcements', {
      token: state.manager.token,
      body: { title: 'Not allowed', body: 'Managers cannot publish announcements.' }
    });
    assert.equal(forbidden.status, 403);

    const badExpiry = await api('POST', '/api/employee/announcements', {
      token: state.owner.token,
      body: { title: 'Expired already', body: 'This should fail validation.', expiresAt: '2020-01-01T00:00:00Z' }
    });
    assert.equal(badExpiry.status, 400);

    const published = await api('POST', '/api/employee/announcements', {
      token: state.owner.token,
      body: {
        title: 'Festive collection launch',
        body: 'All team members are invited to the preview on Friday at 6 pm in the flagship store.',
        priority: 'important'
      }
    });
    assert.equal(published.status, 201);
    const announcement = published.data.announcement;
    assert.equal(announcement.authorName, 'Test Owner');
    assert.equal(announcement.priority, 'important');

    const list = expectOk(await api('GET', '/api/employee/announcements', { token: state.sales.token }), 'announcements');
    assert.ok(list.announcements.some((a) => a.id === announcement.id));

    const salesNotes = expectOk(await api('GET', '/api/employee/notifications?limit=100', { token: state.sales.token }), 'sales notes');
    assert.ok(salesNotes.notifications.some((n) => n.type === 'announcement' && n.title.includes('Festive collection launch')));
    assert.ok(salesNotes.unreadCount >= 1);

    const unreadOnly = expectOk(await api('GET', '/api/employee/notifications?unread=true&limit=100', { token: state.sales.token }), 'unread notes');
    assert.ok(unreadOnly.notifications.length >= 1);
    assert.ok(unreadOnly.notifications.every((n) => n.isRead === false));

    const target = unreadOnly.notifications[0];
    const read = expectOk(await api('POST', `/api/employee/notifications/${target.id}/read`, { token: state.sales.token }), 'mark read');
    assert.equal(read.unreadCount, salesNotes.unreadCount - 1);
    const readAgain = expectOk(await api('POST', `/api/employee/notifications/${target.id}/read`, { token: state.sales.token }), 'mark read idempotent');
    assert.equal(readAgain.unreadCount, salesNotes.unreadCount - 1);

    const readForeign = await api('POST', '/api/employee/notifications/00000000-0000-4000-8000-000000000000/read', { token: state.sales.token });
    assert.equal(readForeign.status, 404);

    const readAll = expectOk(await api('POST', '/api/employee/notifications/read-all', { token: state.sales.token }), 'read all');
    assert.equal(readAll.unreadCount, 0);
    assert.ok(readAll.updated >= 1);

    const archived = expectOk(await api('DELETE', `/api/employee/announcements/${announcement.id}`, { token: state.owner.token }), 'archive');
    assert.equal(archived.success, true);
    const afterArchive = expectOk(await api('GET', '/api/employee/announcements', { token: state.sales.token }), 'after archive');
    assert.equal(afterArchive.announcements.length, 0);
    const archiveAgain = await api('DELETE', `/api/employee/announcements/${crypto.randomUUID()}`, { token: state.owner.token });
    assert.equal(archiveAgain.status, 404);
  });

  /* ------------------------------------------------------------------ */
  test('dashboard, admin overview and activity feed reflect live data per role', async () => {
    for (const role of ['owner', 'manager', 'sales', 'inventory']) {
      const dash = expectOk(await api('GET', '/api/employee/dashboard', { token: state[role].token }), `${role} dashboard`);
      assert.equal(dash.employee.role, role);
      assert.equal(dash.announcement, null);
      assert.ok(Array.isArray(dash.notifications.recent));
      assert.ok(Array.isArray(dash.tasks.upcoming));
      assert.equal(typeof dash.workSummary.presentDaysThisMonth, 'number');
    }

    const salesDash = expectOk(await api('GET', '/api/employee/dashboard', { token: state.sales.token }), 'sales dashboard');
    assert.equal(salesDash.workSummary.openOrders, 0);
    assert.equal(salesDash.workSummary.completedOrders, 1);
    assert.equal(salesDash.workSummary.totalProducts, undefined);
    assert.ok(salesDash.leaves.upcoming);
    assert.equal(salesDash.leaves.upcoming.startDate, istDate(2));

    const invDash = expectOk(await api('GET', '/api/employee/dashboard', { token: state.inventory.token }), 'inventory dashboard');
    assert.equal(invDash.workSummary.totalProducts, 1);
    assert.equal(invDash.workSummary.myPendingInventoryRequests, 0);
    assert.ok(invDash.attendance && invDash.attendance.clockOutAt);
    assert.equal(invDash.workSummary.presentDaysThisMonth, 1);

    const mgrDash = expectOk(await api('GET', '/api/employee/dashboard', { token: state.manager.token }), 'manager dashboard');
    assert.equal(mgrDash.workSummary.activeEmployees, 4);
    assert.equal(mgrDash.workSummary.pendingStockApprovals, 0);
    assert.equal(mgrDash.workSummary.pendingDamageApprovals, 0);

    const overview = expectOk(await api('GET', '/api/employee/admin/overview', { token: state.owner.token }), 'overview');
    assert.equal(overview.overview.employees.total, 4);
    assert.equal(overview.overview.employees.active, 4);
    assert.equal(overview.overview.employees.byRole.owner, 1);
    assert.equal(overview.overview.employees.byRole.manager, 1);
    assert.equal(overview.overview.employees.byRole.sales, 1);
    assert.equal(overview.overview.employees.byRole.inventory, 1);
    assert.equal(overview.overview.attendanceToday.present, 1);
    assert.equal(overview.overview.inventory.totalProducts, 1);
    assert.equal(overview.overview.orders.totalOrders, 2);
    assert.equal(overview.overview.orders.deliveredOrders, 1);
    assert.ok(overview.overview.tasks.total >= 3);
    assert.ok(overview.overview.recentActivity.length > 0);

    const mgrOverview = await api('GET', '/api/employee/admin/overview', { token: state.manager.token });
    assert.equal(mgrOverview.status, 200);

    const activity = expectOk(await api('GET', '/api/employee/admin/activity?limit=100', { token: state.owner.token }), 'activity');
    const actions = new Set(activity.activities.map((a) => a.action));
    for (const expected of ['employee.created', 'order.created', 'order.status_updated', 'task.assigned', 'announcement.published', 'inventory.product_created', 'leave.approved']) {
      assert.ok(actions.has(expected), `activity log should contain ${expected}`);
    }
    const filtered = expectOk(
      await api('GET', `/api/employee/admin/activity?employeeId=${state.owner.employee.id}&limit=100`, { token: state.owner.token }),
      'activity filter'
    );
    assert.ok(filtered.activities.length > 0);
    assert.ok(filtered.activities.every((a) => a.actorEmployeeId === 'OWNER-TEST'));

    const mgrActivity = await api('GET', '/api/employee/admin/activity', { token: state.manager.token });
    assert.equal(mgrActivity.status, 200);
  });

  /* ------------------------------------------------------------------ */
  test('forgot password: admin-issued one-time code resets the password securely', async () => {
    const forgot = await api('POST', '/api/employee/auth/forgot-password', { body: { employeeId: 'sales-001' } });
    assert.equal(forgot.status, 200);
    assert.match(forgot.data.message, /administrator/i);

    const unknown = await api('POST', '/api/employee/auth/forgot-password', { body: { employeeId: 'GHOST-404' } });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.data.message, forgot.data.message);

    const resets = expectOk(await api('GET', '/api/employee/admin/password-resets?status=open', { token: state.owner.token }), 'reset list');
    const request = resets.requests.find((r) => r.employeeId === 'SALES-001');
    assert.ok(request);
    assert.equal(request.status, 'pending');

    const codeRes = await api('POST', `/api/employee/admin/password-resets/${request.id}/code`, { token: state.owner.token });
    const codeData = expectOk(codeRes, 'issue reset code');
    assert.match(codeData.code, /^[A-Z0-9]{10}$/);
    assert.equal(codeData.employeeId, 'SALES-001');
    assert.ok(new Date(codeData.expiresAt).getTime() > Date.now());

    const wrongCode = await api('POST', '/api/employee/auth/reset-password', {
      body: { employeeId: 'SALES-001', code: 'WRONGCODE1', newPassword: 'SalesReset123' }
    });
    assert.equal(wrongCode.status, 400);
    assert.equal(wrongCode.data.code, 'INVALID_RESET_CODE');

    const weak = await api('POST', '/api/employee/auth/reset-password', {
      body: { employeeId: 'SALES-001', code: codeData.code, newPassword: 'abc' }
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.data.code, 'WEAK_PASSWORD');

    const reset = await api('POST', '/api/employee/auth/reset-password', {
      body: { employeeId: 'SALES-001', code: codeData.code, newPassword: 'SalesReset123' }
    });
    expectOk(reset, 'reset password with code');

    const oldSession = await api('GET', '/api/employee/auth/me', { token: state.sales.token });
    assert.equal(oldSession.status, 401);
    const oldPassword = await login('SALES-001', 'SalesPass123');
    assert.equal(oldPassword.status, 401);
    const newLogin = expectOk(await login('SALES-001', 'SalesReset123'), 'login with reset password');
    assert.equal(newLogin.employee.mustChangePassword, false);
    state.sales = { employee: newLogin.employee, token: newLogin.token, password: 'SalesReset123' };

    const reused = await api('POST', '/api/employee/auth/reset-password', {
      body: { employeeId: 'SALES-001', code: codeData.code, newPassword: 'AnotherPass123' }
    });
    assert.equal(reused.status, 400);

    const closed = expectOk(await api('GET', '/api/employee/admin/password-resets?status=open', { token: state.owner.token }), 'closed resets');
    assert.ok(!closed.requests.some((r) => r.id === request.id));

    // Admin-issued temporary password.
    const selfReset = await api('POST', `/api/employee/admin/employees/${state.owner.employee.id}/reset-password`, { token: state.owner.token });
    assert.equal(selfReset.status, 400);
    const direct = await api('POST', `/api/employee/admin/employees/${state.inventory.employee.id}/reset-password`, { token: state.owner.token });
    const directData = expectOk(direct, 'admin reset inventory password');
    assert.ok(directData.temporaryPassword.length >= 10);
    const oldInv = await api('GET', '/api/employee/auth/me', { token: state.inventory.token });
    assert.equal(oldInv.status, 401);
    const tempLogin = expectOk(await login('INV-001', directData.temporaryPassword), 'temp login');
    assert.equal(tempLogin.employee.mustChangePassword, true);
    const tempBlocked = await api('GET', '/api/employee/dashboard', { token: tempLogin.token });
    assert.equal(tempBlocked.status, 403);
    assert.equal(tempBlocked.data.code, 'PASSWORD_CHANGE_REQUIRED');
    const invChanged = expectOk(
      await api('POST', '/api/employee/auth/change-password', {
        token: tempLogin.token,
        body: { currentPassword: directData.temporaryPassword, newPassword: 'InventoryPass456' }
      }),
      'inventory sets new password'
    );
    assert.equal(invChanged.employee.mustChangePassword, false);
    state.inventory = { employee: invChanged.employee, token: tempLogin.token, password: 'InventoryPass456' };
  });

  /* ------------------------------------------------------------------ */
  test('deactivation blocks access, reactivation restores it, and logout revokes the session', async () => {
    const deactivated = expectOk(
      await api('PATCH', `/api/employee/admin/employees/${state.sales.employee.id}`, {
        token: state.owner.token,
        body: { isActive: false }
      }),
      'deactivate sales'
    );
    assert.equal(deactivated.employee.isActive, false);

    const blockedSession = await api('GET', '/api/employee/auth/me', { token: state.sales.token });
    assert.equal(blockedSession.status, 401);
    const blockedLogin = await login('SALES-001', 'SalesReset123');
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.data.code, 'ACCOUNT_INACTIVE');
    const wrongPassInactive = await login('SALES-001', 'DefinitelyWrong1');
    assert.equal(wrongPassInactive.status, 401);

    const reactivated = expectOk(
      await api('PATCH', `/api/employee/admin/employees/${state.sales.employee.id}`, {
        token: state.owner.token,
        body: { isActive: true }
      }),
      'reactivate sales'
    );
    assert.equal(reactivated.employee.isActive, true);

    const relogin = expectOk(await login('SALES-001', 'SalesReset123'), 'sales login after reactivation');
    state.sales.token = relogin.token;
    expectOk(await api('GET', '/api/employee/dashboard', { token: state.sales.token }), 'dashboard after reactivation');

    const logout = await api('POST', '/api/employee/auth/logout', { token: state.sales.token });
    assert.equal(logout.status, 200);
    const afterLogout = await api('GET', '/api/employee/auth/me', { token: state.sales.token });
    assert.equal(afterLogout.status, 401);
    assert.equal(afterLogout.data.code, 'SESSION_INVALID');
  });
}
