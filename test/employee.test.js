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
    assert.ok(html.includes('Version 1.1.0'));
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
      body: { employeeId: 'BAD-002', name: 'Bad Role', role: 'astronaut' }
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
      ['GET', '/api/employee/inventory/products', state.sales.token, 200],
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
      ['GET', '/api/employee/app/release', state.sales.token, 200],
      ['GET', '/api/employee/app/release', state.inventory.token, 200],
      ['GET', '/api/employee/app/release', state.manager.token, 200]
    ];
    for (const [method, path, token, expected] of cases) {
      const res = await api(method, path, { token, ...(method === 'POST' ? { body: {} } : {}) });
      assert.equal(res.status, expected, `${method} ${path} should return ${expected}, got ${res.status} ${JSON.stringify(res.data)}`);
    }

    const release = expectOk(await api('GET', '/api/employee/app/release', { token: state.owner.token }), 'app release');
    assert.equal(release.release.downloadUrl, APK_URL);
    assert.equal(release.release.version, '1.1.0');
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
      token: state.sales.token,
      body: { title: 'Not allowed', body: 'Sales employees cannot publish announcements.' }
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
    assert.equal(salesDash.workSummary.totalProducts, 1, 'Sales (rank 2) inherits read-only inventory from lower ranks');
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

  /* ------------------------------------------------------------------ */
  test('organisational hierarchy, 12 tiers and 86 roles are exposed and accepted by the database', async () => {
    const perms = require('../lib/employee/permissions');
    const unauth = await api('GET', '/api/employee/meta/roles');
    assert.equal(unauth.status, 401);

    const catalogRes = expectOk(await api('GET', '/api/employee/meta/roles', { token: state.owner.token }), 'role catalogue');
    assert.equal(catalogRes.success, true);
    assert.equal(catalogRes.hierarchy.length, 12);
    assert.deepEqual(catalogRes.hierarchy.map((l) => l.rank), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.equal(catalogRes.hierarchy[0].label, 'Interns / Apprentices / Support Staff');
    assert.equal(catalogRes.hierarchy.find((l) => l.rank === 8).label, 'Executive Leadership / C-Suite');
    assert.equal(catalogRes.hierarchy[11].label, 'Board of Directors');

    assert.equal(catalogRes.groups.length, 12);
    assert.equal(catalogRes.roles.length, 86);
    assert.deepEqual(catalogRes.roles.map((r) => r.key), perms.ROLES);
    assert.deepEqual(
      catalogRes.groups.map((g) => g.key),
      [
        'executive', 'creative_design', 'production', 'technology', 'marketing', 'finance',
        'hr', 'sales_retail', 'supply_chain', 'legal_compliance', 'research_product', 'general'
      ]
    );
    const groupByKey = new Map(catalogRes.groups.map((g) => [g.key, g]));
    const catalogByKey = new Map(catalogRes.roles.map((r) => [r.key, r]));
    assert.equal(catalogByKey.size, catalogRes.roles.length, 'role keys must be unique');
    for (const role of catalogRes.roles) {
      assert.ok(role.label && role.description && role.groupLabel && role.rankLabel);
      assert.ok(Number.isInteger(role.rank) && role.rank >= 0 && role.rank <= 11);
      assert.equal(role.rankLabel, catalogRes.hierarchy[role.rank].label);
      const group = groupByKey.get(role.group);
      assert.ok(group, `role ${role.key} belongs to a declared group`);
      assert.ok(group.roles.includes(role.key));
      assert.equal(role.groupLabel, group.label);
    }
    for (const expected of [
      'board_director', 'owner', 'ceo', 'coo', 'cfo', 'cto', 'cco', 'cmo', 'chro', 'cpo', 'cso', 'clo', 'cdo', 'evp',
      'hod_creative_design', 'art_director', 'creative_director', 'fashion_designer', 'textile_designer', 'pattern_maker',
      'sample_tailor', 'fashion_merchandiser', 'fashion_buyer', 'stylist', 'junior_designer', 'hod_production',
      'production_manager', 'quality_manager', 'quality_control', 'sourcing_executive', 'hod_technology',
      'software_developer', 'data_scientist', 'data_analyst', 'it_support', 'technology_sales', 'hod_marketing',
      'marketing_manager', 'brand_manager', 'digital_marketing', 'content_creator', 'graphic_designer', 'photographer',
      'pr_executive', 'makeup_artist', 'hod_finance', 'finance_manager', 'financial_analyst', 'accountant', 'junior_analyst',
      'hod_hr', 'hr_manager', 'recruitment_manager', 'hr_executive', 'talent_specialist', 'hod_sales_retail',
      'store_manager', 'sales_manager', 'ecommerce_manager', 'crm_manager', 'sales', 'retail_associate',
      'customer_support', 'visual_merchandiser', 'hod_supply_chain', 'logistics_manager', 'warehouse_manager',
      'inventory_manager', 'logistics_coordinator', 'inventory', 'supply_chain_analyst', 'hod_legal',
      'contract_manager', 'legal_counsel', 'compliance_officer', 'hod_research_product', 'rd_manager',
      'sustainability_lead', 'product_developer', 'team_lead', 'admin_executive', 'junior_professional',
      'intern', 'support_staff', 'manager', 'operations_manager'
    ]) {
      assert.ok(catalogByKey.has(expected), `catalogue should include ${expected}`);
    }
    assert.equal(catalogByKey.get('board_director').rank, 11);
    assert.equal(catalogByKey.get('owner').label, 'Founder / Owner / Shareholders');
    assert.equal(catalogByKey.get('ceo').rank, 9);
    assert.equal(catalogByKey.get('coo').rank, 8);
    assert.equal(catalogByKey.get('hod_hr').rank, 6);
    assert.equal(catalogByKey.get('technology_sales').groupLabel, 'Technology');
    assert.equal(catalogByKey.get('inventory').label, 'Inventory Employee');
    assert.equal(catalogByKey.get('intern').rank, 0);

    // Strict hierarchy invariant: a higher rank can operate every lower rank.
    assert.equal(perms.permissionsFor('owner').length, perms.ALL_PERMISSIONS.length);
    for (const higher of catalogRes.roles) {
      for (const lower of catalogRes.roles) {
        if (lower.rank >= higher.rank) continue;
        const effectiveHigher = perms.permissionsFor(higher.key);
        for (const permission of perms.permissionsFor(lower.key)) {
          assert.ok(effectiveHigher.includes(permission), `${higher.key} (rank ${higher.rank}) must inherit ${permission} from ${lower.key} (rank ${lower.rank})`);
        }
      }
    }
    for (const lower of ['intern', 'sales', 'inventory', 'technology_sales', 'hr_manager', 'data_analyst', 'creative_director', 'ceo']) {
      assert.ok(perms.permissionsFor(lower).every((perm) => perms.hasPermission('board_director', perm)), `Board can operate ${lower}`);
      assert.ok(perms.permissionsFor(lower).every((perm) => perms.hasPermission('coo', perm)), `COO can operate ${lower}`);
    }

    const legacyRoleKeys = ['owner', 'manager', 'sales', 'inventory'];
    const addedRoles = catalogRes.roles.filter((r) => !legacyRoleKeys.includes(r.key));
    assert.equal(addedRoles.length, 82);

    // Representative roles across the hierarchy go through the real API.
    const apiCreatedRoles = [
      { role: 'board_director', employeeId: 'NEW-BOARD-01' },
      { role: 'ceo', employeeId: 'NEW-CEO-01' },
      { role: 'coo', employeeId: 'NEW-COO-01' },
      { role: 'hod_hr', employeeId: 'NEW-HODHR-01' },
      { role: 'creative_director', employeeId: 'NEW-CREATE-01' },
      { role: 'operations_manager', employeeId: 'NEW-OPS-01' },
      { role: 'hr_manager', employeeId: 'NEW-HR-01' },
      { role: 'store_manager', employeeId: 'NEW-STORE-01' },
      { role: 'fashion_designer', employeeId: 'NEW-DESIGN-01' },
      { role: 'data_analyst', employeeId: 'NEW-DATA-01' },
      { role: 'technology_sales', employeeId: 'NEW-TECH-01' },
      { role: 'intern', employeeId: 'NEW-INTERN-01' }
    ];
    state.customRoleEmployees = {};
    for (const spec of apiCreatedRoles) {
      const role = catalogByKey.get(spec.role);
      assert.ok(role, `representative role ${spec.role} must exist in catalogue`);
      const created = await api('POST', '/api/employee/admin/employees', {
        token: state.owner.token,
        body: {
          employeeId: spec.employeeId,
          name: `${role.label} Test`,
          role: spec.role,
          password: 'InitialPass123'
        }
      });
      assert.equal(created.status, 201, `create ${spec.role}: ${JSON.stringify(created.data)}`);
      assert.equal(created.data.employee.role, spec.role);
      assert.equal(created.data.employee.roleLabel, role.label);
      assert.equal(created.data.employee.mustChangePassword, true);
      state.customRoleEmployees[spec.role] = { id: created.data.employee.id, employeeId: spec.employeeId };
    }

    // Every remaining role is inserted directly so the database CHECK constraint itself is exercised.
    const apiRoleKeys = new Set(apiCreatedRoles.map((r) => r.role));
    const bulkRoles = addedRoles.filter((r) => !apiRoleKeys.has(r.key));
    assert.equal(bulkRoles.length, 70);
    const sharedHash = await sec.hashPassword('InitialPass123');
    const now = new Date().toISOString();
    const params = [];
    const tuples = [];
    state.bulkEmployees = {};
    bulkRoles.forEach((role, index) => {
      const id = crypto.randomUUID();
      const employeeId = `BULK-${String(index + 1).padStart(2, '0')}`;
      const base = params.length;
      params.push(id, employeeId, `${role.label} Test`, role.key, sharedHash, now, state.owner.employee.id);
      tuples.push(
        `($${base + 1}::uuid, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, TRUE, TRUE, $${base + 6}::timestamptz, $${base + 6}::timestamptz, $${base + 7}::uuid)`
      );
      state.bulkEmployees[role.key] = { id, employeeId };
    });
    await sqlClient.query(
      `INSERT INTO "${SCHEMA}"."echo_employees"
         (id, employee_id, name, role, password_hash, is_active, must_change_password, created_at, updated_at, created_by)
       VALUES ${tuples.join(', ')}`,
      params
    );

    const list = expectOk(
      await api('GET', '/api/employee/admin/employees?status=active', { token: state.owner.token }),
      'all active employees'
    );
    assert.equal(list.summary.total, 86);
    assert.equal(list.summary.active, 86);
    assert.equal(list.summary.inactive, 0);
    assert.equal(Object.keys(list.summary.byRole).length, 86);
    for (const role of catalogRes.roles) {
      assert.equal(list.summary.byRole[role.key], 1, `exactly one employee should hold ${role.key}`);
    }
    assert.equal(list.employees.length, 86);
    assert.equal(list.employees[0].role, 'board_director', 'employee list should follow hierarchy influence, Board first');
    assert.equal(list.employees[1].role, 'owner');
    assert.equal(list.employees[2].role, 'ceo');

    const techList = expectOk(
      await api('GET', '/api/employee/admin/employees?role=technology_sales', { token: state.owner.token }),
      'filter by technology sales'
    );
    assert.equal(techList.employees.length, 1);
    assert.equal(techList.employees[0].roleLabel, 'Technology Sales Executive');
    const badFilter = await api('GET', '/api/employee/admin/employees?role=astronaut', { token: state.owner.token });
    assert.equal(badFilter.status, 400);

    const overview = expectOk(
      await api('GET', '/api/employee/admin/overview', { token: state.owner.token }),
      'overview after adding every role'
    );
    assert.equal(overview.overview.employees.total, 86);
    assert.equal(overview.overview.employees.active, 86);
    assert.equal(overview.overview.employees.byRole.board_director, 1);
    assert.equal(overview.overview.employees.byRole.technology_sales, 1);
    assert.equal(overview.overview.employees.byRole.inventory, 1);
    assert.equal(overview.overview.employees.byRole.intern, 1);
    assert.equal(overview.overview.employees.roleGroups.length, 12);
    assert.deepEqual(
      Object.fromEntries(overview.overview.employees.roleGroups.map((g) => [g.key, g.count])),
      {
        executive: 16, creative_design: 11, production: 5, technology: 6, marketing: 9, finance: 5,
        hr: 5, sales_retail: 9, supply_chain: 7, legal_compliance: 4, research_product: 4, general: 5
      }
    );
    assert.equal(overview.overview.employees.byGroup.executive, 16);
    assert.equal(overview.overview.employees.byGroup.technology, 6);
    assert.equal(overview.overview.employees.byGroup.general, 5);
  });

  /* ------------------------------------------------------------------ */
  test('higher positions operate lower positions, and non-Owner executives cannot manage Owner accounts', async () => {
    const reps = state.customRoleEmployees;
    const temp = 'InitialPass123';
    const board = await onboard(reps.board_director.employeeId, temp, 'BoardPass123');
    assert.equal(board.employee.roleLabel, 'Board of Directors');
    const ceo = await onboard(reps.ceo.employeeId, temp, 'CeoPass123');
    assert.equal(ceo.employee.roleLabel, 'Chief Executive Officer (CEO)');
    const coo = await onboard(reps.coo.employeeId, temp, 'CooPass123');
    assert.equal(coo.employee.roleLabel, 'COO — Operations');
    const hodHr = await onboard(reps.hod_hr.employeeId, temp, 'HodHrPass123');
    assert.equal(hodHr.employee.roleLabel, 'Director / HOD — HR');
    const hr = await onboard(reps.hr_manager.employeeId, temp, 'HrManagerPass123');
    assert.equal(hr.employee.roleLabel, 'HR Manager');
    const techSales = await onboard(reps.technology_sales.employeeId, temp, 'TechSalesPass123');
    assert.equal(techSales.employee.roleLabel, 'Technology Sales Executive');
    const designer = await onboard(reps.fashion_designer.employeeId, temp, 'DesignerPass123');
    assert.equal(designer.employee.roleLabel, 'Fashion Designer');
    const storeManager = await onboard(reps.store_manager.employeeId, temp, 'StoreMgrPass123');
    assert.equal(storeManager.employee.roleLabel, 'Store Manager');
    const analyst = await onboard(reps.data_analyst.employeeId, temp, 'DataAnalystPass123');
    assert.equal(analyst.employee.roleLabel, 'Data Analyst');
    const intern = await onboard(reps.intern.employeeId, temp, 'InternPass123');
    assert.equal(intern.employee.roleLabel, 'Intern / Apprentice / Support Staff');
    const creative = await onboard(reps.creative_director.employeeId, temp, 'CreativePass123');
    assert.equal(creative.employee.roleLabel, 'Creative Director');
    const ops = await onboard(reps.operations_manager.employeeId, temp, 'OpsManagerPass123');
    assert.equal(ops.employee.roleLabel, 'Operations Manager');
    const support = await onboard(state.bulkEmployees.customer_support.employeeId, temp, 'SupportPass123');
    assert.equal(support.employee.roleLabel, 'Customer Support Executive');

    const missingAnnouncementId = crypto.randomUUID();
    // [method, path, token, expectedStatus, body?]
    const cases = [
      // Interns & support staff: base access only
      ['GET', '/api/employee/meta/roles', intern.token, 200],
      ['GET', '/api/employee/dashboard', intern.token, 200],
      ['GET', '/api/employee/orders', intern.token, 403],
      ['GET', '/api/employee/inventory/products', intern.token, 403],
      ['GET', '/api/employee/admin/employees', intern.token, 403],
      ['GET', '/api/employee/admin/overview', intern.token, 403],
      ['POST', '/api/employee/announcements', intern.token, 403, {}],
      ['DELETE', `/api/employee/announcements/${missingAnnouncementId}`, intern.token, 403],
      ['GET', '/api/employee/app/release', intern.token, 200],
      // Technology Sales Executive (rank 2): can create/update orders and inherits read-only inventory
      ['GET', '/api/employee/orders', techSales.token, 200],
      ['POST', '/api/employee/orders', techSales.token, 400, {}],
      ['GET', '/api/employee/inventory/products', techSales.token, 200],
      ['POST', '/api/employee/inventory/stock-requests', techSales.token, 403, {}],
      ['GET', '/api/employee/admin/employees', techSales.token, 403],
      ['GET', '/api/employee/admin/overview', techSales.token, 403],
      ['GET', '/api/employee/app/release', techSales.token, 200],
      // Data Analyst (rank 2): read-only orders + stock + statistics
      ['GET', '/api/employee/orders', analyst.token, 200],
      ['GET', '/api/employee/orders/stats', analyst.token, 200],
      ['GET', '/api/employee/inventory/products', analyst.token, 200],
      ['GET', '/api/employee/admin/overview', analyst.token, 200],
      ['GET', '/api/employee/admin/activity', analyst.token, 403],
      ['GET', '/api/employee/admin/employees', analyst.token, 403],
      ['POST', '/api/employee/orders', analyst.token, 403, {}],
      // Customer Support (rank 2): fulfilment + PII, no order creation or stats
      ['GET', '/api/employee/orders', support.token, 200],
      ['POST', '/api/employee/orders', support.token, 403, {}],
      ['GET', '/api/employee/orders/stats', support.token, 403],
      // Fashion Designer (rank 3): inherits Sales, PR, HR Executive and Analyst permissions
      ['GET', '/api/employee/admin/employees', designer.token, 200],
      ['GET', '/api/employee/admin/overview', designer.token, 200],
      ['GET', '/api/employee/admin/activity', designer.token, 403],
      ['POST', '/api/employee/orders', designer.token, 400, {}],
      ['POST', '/api/employee/inventory/stock-requests', designer.token, 400, {}],
      ['POST', '/api/employee/inventory/products', designer.token, 403, {}],
      ['DELETE', `/api/employee/announcements/${missingAnnouncementId}`, designer.token, 404],
      // Store Manager (rank 5): team, full orders, inventory ops, but no activity log
      ['GET', '/api/employee/orders', storeManager.token, 200],
      ['POST', '/api/employee/orders', storeManager.token, 400, {}],
      ['GET', '/api/employee/orders/stats', storeManager.token, 200],
      ['GET', '/api/employee/admin/overview', storeManager.token, 200],
      ['GET', '/api/employee/admin/activity', storeManager.token, 403],
      ['GET', '/api/employee/attendance/team', storeManager.token, 200],
      ['GET', '/api/employee/leave/team', storeManager.token, 200],
      ['GET', '/api/employee/admin/password-resets', storeManager.token, 403],
      ['POST', '/api/employee/inventory/products', storeManager.token, 403, {}],
      // HR Manager (rank 5): staff accounts and reset codes, no activity log
      ['GET', '/api/employee/admin/password-resets', hr.token, 200],
      ['GET', '/api/employee/admin/activity', hr.token, 403],
      ['GET', '/api/employee/admin/overview', hr.token, 200],
      // Creative Director / Operations Manager (rank 6 & 5): full module access incl. activity log for Director
      ['GET', '/api/employee/admin/activity', creative.token, 200],
      ['GET', '/api/employee/admin/overview', creative.token, 200],
      ['POST', '/api/employee/inventory/products', creative.token, 400, {}],
      ['DELETE', `/api/employee/announcements/${missingAnnouncementId}`, creative.token, 404],
      ['GET', '/api/employee/admin/activity', ops.token, 403],
      ['GET', '/api/employee/admin/overview', ops.token, 200],
      ['GET', '/api/employee/leave/team', ops.token, 200],
      // Director / HOD — HR (rank 6): full operational permissions, Owner accounts still protected
      ['GET', '/api/employee/admin/activity', hodHr.token, 200],
      ['GET', '/api/employee/admin/password-resets', hodHr.token, 200],
      ['POST', '/api/employee/inventory/products', hodHr.token, 400, {}],
      // Executive tiers (COO rank 8, CEO rank 9, Board rank 11): operate every lower position
      ...[coo, ceo, board].flatMap((exec) => [
        ['GET', '/api/employee/admin/overview', exec.token, 200],
        ['GET', '/api/employee/admin/activity', exec.token, 200],
        ['GET', '/api/employee/admin/employees', exec.token, 200],
        ['GET', '/api/employee/admin/password-resets', exec.token, 200],
        ['GET', '/api/employee/orders', exec.token, 200],
        ['GET', '/api/employee/orders/stats', exec.token, 200],
        ['GET', '/api/employee/inventory/products', exec.token, 200],
        ['GET', '/api/employee/leave/team', exec.token, 200],
        ['POST', '/api/employee/inventory/products', exec.token, 400, {}],
        ['DELETE', `/api/employee/announcements/${missingAnnouncementId}`, exec.token, 404],
        ['GET', '/api/employee/app/release', exec.token, 200]
      ])
    ];
    for (const [method, path, token, expected, body] of cases) {
      const res = await api(method, path, { token, ...(body !== undefined ? { body } : {}) });
      assert.equal(res.status, expected, `${method} ${path} expected ${expected}, got ${res.status}: ${JSON.stringify(res.data)}`);
    }

    // Customer PII: lower-rank sales without orders.pii see masked data; higher ranks see real details.
    const ownerOrders = expectOk(await api('GET', '/api/employee/orders', { token: state.owner.token }), 'owner orders');
    const techSalesOrders = expectOk(await api('GET', '/api/employee/orders', { token: techSales.token }), 'masked orders');
    const cooOrders = expectOk(await api('GET', '/api/employee/orders', { token: coo.token }), 'COO orders');
    const designerOrders = expectOk(await api('GET', '/api/employee/orders', { token: designer.token }), 'designer orders');
    const sample = ownerOrders.orders[0];
    assert.ok(sample, 'orders created earlier in the suite should exist');
    const maskedSample = techSalesOrders.orders.find((o) => o.id === sample.id);
    const cooSample = cooOrders.orders.find((o) => o.id === sample.id);
    const designerSample = designerOrders.orders.find((o) => o.id === sample.id);
    assert.ok(maskedSample && cooSample && designerSample);
    assert.ok(maskedSample.customerName.includes('•'), 'roles without orders.pii should receive masked customer names');
    assert.ok(maskedSample.customerPhone.includes('•'), 'roles without orders.pii should receive masked customer phone numbers');
    assert.equal(cooSample.customerName, sample.customerName);
    assert.equal(cooSample.customerPhone, sample.customerPhone);
    assert.equal(designerSample.customerName, sample.customerName, 'rank 3 inherits orders.pii from lower ranks');

    // Owner accounts stay exclusively under Owner control, even for C-suite and Board.
    const ownerId = state.owner.employee.id;
    const forbiddenAdmin = [
      ['POST', '/api/employee/admin/employees', { employeeId: 'ROGUE-OWNER', name: 'Rogue Owner', role: 'owner', password: 'RogueOwnerPass123' }],
      ['PATCH', `/api/employee/admin/employees/${ownerId}`, { name: 'Renamed Owner' }],
      ['PATCH', `/api/employee/admin/employees/${ownerId}`, { role: 'intern' }],
      ['PATCH', `/api/employee/admin/employees/${ownerId}`, { isActive: false }],
      ['POST', `/api/employee/admin/employees/${ownerId}/reset-password`, undefined],
      ['PATCH', `/api/employee/admin/employees/${intern.employee.id}`, { role: 'owner' }]
    ];
    for (const admin of [hr, hodHr, coo, ceo, board]) {
      for (const [method, path, body] of forbiddenAdmin) {
        const res = await api(method, path, { token: admin.token, ...(body !== undefined ? { body } : {}) });
        assert.equal(res.status, 403, `${admin.employee.role} ${method} ${path} must be forbidden, got ${res.status}: ${JSON.stringify(res.data)}`);
        assert.equal(res.data.code, 'FORBIDDEN');
      }
    }
    const ownerStillThere = expectOk(await api('GET', '/api/employee/auth/me', { token: state.owner.token }), 'owner intact');
    assert.equal(ownerStillThere.employee.name, state.owner.employee.name);
    assert.equal(ownerStillThere.employee.role, 'owner');

    // Non-Owner administrators can still manage staff accounts.
    const hrHire = await api('POST', '/api/employee/admin/employees', {
      token: hr.token,
      body: { employeeId: 'HR-HIRE-01', name: 'New Content Hire', role: 'content_creator', password: 'ContentHire123' }
    });
    assert.equal(hrHire.status, 201);
    assert.equal(hrHire.data.employee.roleLabel, 'Content Creator');
    assert.equal(hrHire.data.employee.mustChangePassword, true);
    const hrEdit = await api('PATCH', `/api/employee/admin/employees/${intern.employee.id}`, {
      token: hr.token,
      body: { phone: '+919876500099' }
    });
    assert.equal(hrEdit.status, 200);
    assert.equal(hrEdit.data.employee.phone, '+919876500099');

    // Owner password-reset requests stay hidden from all non-Owner administrators.
    const forgotOwner = await api('POST', '/api/employee/auth/forgot-password', { body: { employeeId: 'OWNER-TEST' } });
    assert.equal(forgotOwner.status, 200);
    const ownerResets = expectOk(
      await api('GET', '/api/employee/admin/password-resets?status=open', { token: state.owner.token }),
      'owner reset list'
    );
    const ownerRequest = ownerResets.requests.find((r) => r.employeeId === 'OWNER-TEST' && r.status === 'pending');
    assert.ok(ownerRequest, 'Owner should see the Owner reset request');
    for (const admin of [hr, hodHr, coo, ceo, board]) {
      const adminResets = expectOk(
        await api('GET', '/api/employee/admin/password-resets?status=all', { token: admin.token }),
        `${admin.employee.role} full reset history`
      );
      assert.ok(adminResets.requests.some((r) => r.employeeId === 'SALES-001' && r.status === 'completed'), 'administrators can see regular reset history');
      assert.ok(!adminResets.requests.some((r) => r.employeeId === 'OWNER-TEST'), 'non-Owner administrators must not see Owner reset requests');
      const issueOwner = await api('POST', `/api/employee/admin/password-resets/${ownerRequest.id}/code`, { token: admin.token });
      assert.equal(issueOwner.status, 403);
      assert.equal(issueOwner.data.code, 'FORBIDDEN');
    }
    const ownerIssue = await api('POST', `/api/employee/admin/password-resets/${ownerRequest.id}/code`, { token: state.owner.token });
    const ownerCode = expectOk(ownerIssue, 'owner issues own reset code');
    assert.match(ownerCode.code, /^[A-Z0-9]{10}$/);

    // Administrators can still help a regular employee with a reset code.
    const forgotIntern = await api('POST', '/api/employee/auth/forgot-password', { body: { employeeId: intern.employee.employeeId } });
    assert.equal(forgotIntern.status, 200);
    const hrResetsNow = expectOk(
      await api('GET', '/api/employee/admin/password-resets?status=open', { token: hr.token }),
      'HR sees staff reset requests'
    );
    const internRequest = hrResetsNow.requests.find((r) => r.employeeId === intern.employee.employeeId && r.status === 'pending');
    assert.ok(internRequest, 'HR should see regular staff reset requests');
    const hrIssueIntern = await api('POST', `/api/employee/admin/password-resets/${internRequest.id}/code`, { token: hr.token });
    const internCode = expectOk(hrIssueIntern, 'HR issues staff reset code');
    assert.match(internCode.code, /^[A-Z0-9]{10}$/);

    // Owners can still create and deactivate other Owner accounts.
    const secondOwner = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'OWNER-002', name: 'Second Owner', role: 'owner', password: 'SecondOwnerPass123' }
    });
    assert.equal(secondOwner.status, 201);
    assert.equal(secondOwner.data.employee.roleLabel, 'Founder / Owner / Shareholders');
    const retireSecondOwner = await api('PATCH', `/api/employee/admin/employees/${secondOwner.data.employee.id}`, {
      token: state.owner.token,
      body: { isActive: false }
    });
    assert.equal(retireSecondOwner.status, 200);
    assert.equal(retireSecondOwner.data.employee.isActive, false);

    // Role changes between catalogue roles work and unknown roles are rejected.
    const softwareDev = state.bulkEmployees.software_developer;
    const moved = await api('PATCH', `/api/employee/admin/employees/${softwareDev.id}`, {
      token: state.owner.token,
      body: { role: 'data_analyst' }
    });
    assert.equal(moved.status, 200, JSON.stringify(moved.data));
    assert.equal(moved.data.employee.role, 'data_analyst');
    assert.equal(moved.data.employee.roleLabel, 'Data Analyst');
    const restored = await api('PATCH', `/api/employee/admin/employees/${softwareDev.id}`, {
      token: state.owner.token,
      body: { role: 'software_developer' }
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.data.employee.roleLabel, 'Software Engineer / Developer');
    const invalidRole = await api('PATCH', `/api/employee/admin/employees/${softwareDev.id}`, {
      token: state.owner.token,
      body: { role: 'astronaut' }
    });
    assert.equal(invalidRole.status, 400);
  });

  /* ------------------------------------------------------------------ */
  test('legacy four-role database constraint is migrated to the full catalogue on boot', async () => {
    const path = require('path');
    const { createStore } = require('../lib/employee/store');
    const { loadConfig } = require('../lib/employee/config');
    const { ROLES } = require('../lib/employee/permissions');
    const table = `"${SCHEMA}"."echo_employees"`;

    const roleConstraints = async () => {
      const rows = await sqlClient.query(
        `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
           FROM pg_constraint c
           JOIN pg_class t ON t.oid = c.conrelid
           JOIN pg_namespace n ON n.oid = t.relnamespace
          WHERE c.contype = 'c' AND n.nspname = $1 AND t.relname = 'echo_employees'`,
        [SCHEMA]
      );
      return rows.filter((r) => /role/i.test(r.def) && (/= ANY/i.test(r.def) || /\bIN\b/i.test(r.def)));
    };

    // Simulate an existing deployment whose employees table still has the original four-role check.
    const original = await roleConstraints();
    assert.equal(original.length, 1);
    assert.ok(original[0].def.includes("'intern'"));
    const checkName = String(original[0].conname).replace(/"/g, '""');
    await sqlClient.query(`ALTER TABLE ${table} DROP CONSTRAINT "${checkName}"`, []);
    await sqlClient.query(
      `ALTER TABLE ${table} ADD CONSTRAINT "${checkName}" CHECK (role IN ('owner','manager','sales','inventory')) NOT VALID`,
      []
    );
    const legacy = await roleConstraints();
    assert.equal(legacy.length, 1);
    assert.ok(legacy[0].def.includes("'sales'"));
    assert.ok(!legacy[0].def.includes("'intern'"));

    // Booting a fresh store instance runs the migration exactly as it does on Render.
    const config = loadConfig(
      { ...process.env, ECHO_DB_SCHEMA: SCHEMA, ECHO_OWNER_PASSWORD: 'OwnerTemp123' },
      { mobileDir: path.resolve(__dirname, '..', 'mobile') }
    );
    assert.equal(config.schema, SCHEMA);
    const migratedStore = createStore({ sql: sqlClient, config });
    await migratedStore.ready();

    const migrated = await roleConstraints();
    assert.equal(migrated.length, 1);
    for (const role of ROLES) {
      assert.ok(migrated[0].def.includes(`'${role}'`), `migrated constraint should allow ${role}`);
    }

    // Idempotent: booting again leaves exactly one role check in place.
    const secondStore = createStore({ sql: sqlClient, config });
    await secondStore.ready();
    const again = await roleConstraints();
    assert.equal(again.length, 1);
    for (const role of ROLES) {
      assert.ok(again[0].def.includes(`'${role}'`), `role check should still allow ${role}`);
    }

    // The application store can now create another new-role employee.
    const created = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'MIG-001', name: 'Post Migration Hire', role: 'textile_designer', password: 'PostMigrate123' }
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.employee.role, 'textile_designer');
    assert.equal(created.data.employee.roleLabel, 'Textile & Print Designer');
    const rejected = await api('POST', '/api/employee/admin/employees', {
      token: state.owner.token,
      body: { employeeId: 'MIG-002', name: 'Invalid Role', role: 'astronaut', password: 'AstronautPass123' }
    });
    assert.equal(rejected.status, 400);
  });
}
