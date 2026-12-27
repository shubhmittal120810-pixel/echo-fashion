'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { createLimiter } = require('../rate-limit');
const { ROLES, ROLE_GROUPS, HIERARCHY_LEVELS, isRole, permissionsFor, roleCatalog, emptyRoleCounts } = require('../permissions');
const { serializeEmployee } = require('../store');

const EMPLOYEE_ID_RE = /^[A-Z0-9][A-Z0-9._-]{2,19}$/;
const RESET_CODE_TTL_MS = 30 * 60 * 1000;

function normalizeEmployeeId(value) {
  return String(value || '').trim().toUpperCase();
}

function validateEmployeeId(value) {
  const id = normalizeEmployeeId(value);
  if (!EMPLOYEE_ID_RE.test(id)) {
    throw Object.assign(new Error('Employee ID must be 3–20 characters using letters, numbers, dots, dashes or underscores.'), {
      code: 'VALIDATION_ERROR'
    });
  }
  return id;
}

module.exports = function authRoutes(app) {
  const { store, config } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  const loginLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 8 });
  const forgotLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 5 });
  const resetLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 12 });

  async function loadEmployeeRow(id) {
    return one(`SELECT * FROM ${tbl('employees')} WHERE id = $1::uuid`, [id]);
  }

  async function activeOwnerCount(excludeId) {
    const row = await one(
      `SELECT COUNT(*)::int AS n FROM ${tbl('employees')} WHERE role = 'owner' AND is_active = TRUE AND id <> $1::uuid`,
      [excludeId]
    );
    return row ? row.n : 0;
  }

  function isOwner(employee) {
    return Boolean(employee && employee.role === 'owner');
  }

  // Non-Owner administrators (for example an HR Manager) may manage staff
  // accounts, but Owner accounts stay exclusively under Owner control.
  function guardOwnerTarget(actor, target, action) {
    if (target.role === 'owner' && !isOwner(actor)) {
      fail(403, 'FORBIDDEN', `Only an Owner can ${action} an Owner account.`);
    }
  }

  function guardOwnerRole(actor, role) {
    if (role === 'owner' && !isOwner(actor)) {
      fail(403, 'FORBIDDEN', 'Only an Owner can assign the Owner role.');
    }
  }

  return [
    /* ------------------------------- session ------------------------------- */
    {
      method: 'POST',
      path: '/api/employee/auth/login',
      public: true,
      handler: async (ctx) => {
        const employeeId = normalizeEmployeeId(sec.str(ctx.body.employeeId, 'Employee ID', { min: 3, max: 32 }));
        const password = sec.str(ctx.body.password, 'Password', { min: 1, max: 200, trim: false });

        const limitKey = `${ctx.ip}|${employeeId}`;
        const wait = loginLimiter.retryAfter(limitKey);
        if (wait > 0) {
          fail(429, 'RATE_LIMITED', 'Too many sign-in attempts. Please wait a few minutes and try again.', { retryAfter: wait });
        }

        const row = await one(`SELECT * FROM ${tbl('employees')} WHERE employee_id = $1`, [employeeId]);
        if (!row) {
          await sec.verifyPassword(password, sec.DUMMY_HASH);
          loginLimiter.hit(limitKey);
          fail(401, 'INVALID_CREDENTIALS', 'Invalid employee ID or password.');
        }

        const ok = await sec.verifyPassword(password, row.password_hash);
        if (!ok) {
          loginLimiter.hit(limitKey);
          fail(401, 'INVALID_CREDENTIALS', 'Invalid employee ID or password.');
        }
        if (!row.is_active) {
          fail(403, 'ACCOUNT_INACTIVE', 'Your account is deactivated. Please contact an administrator.');
        }
        loginLimiter.clear(limitKey);

        const now = new Date();
        const expiresAt = new Date(now.getTime() + config.sessionHours * 3600 * 1000);
        const token = sec.generateSessionToken();
        const tokenHash = sec.sha256Hex(token);

        // Opportunistic cleanup of this employee's expired sessions.
        await q(`DELETE FROM ${tbl('sessions')} WHERE employee_pk = $1::uuid AND expires_at <= $2::timestamptz`, [
          row.id,
          now.toISOString()
        ]);
        await q(
          `INSERT INTO ${tbl('sessions')} (id, employee_pk, token_hash, created_at, expires_at, last_seen_at, ip)
           VALUES ($1, $2::uuid, $3, $4::timestamptz, $5::timestamptz, $4::timestamptz, $6)`,
          [crypto.randomUUID(), row.id, tokenHash, now.toISOString(), expiresAt.toISOString(), ctx.ip]
        );
        await q(`UPDATE ${tbl('employees')} SET last_login_at = $1::timestamptz, updated_at = $1::timestamptz WHERE id = $2::uuid`, [
          now.toISOString(),
          row.id
        ]);

        const employee = { id: row.id, employeeId: row.employee_id, name: row.name, role: row.role };
        await store.logActivity({ employee, action: 'auth.login', entityType: 'employee', entityId: row.id });

        // Attendance reminder: once per business day, only when not yet clocked in.
        try {
          const today = sec.istDateStr(now);
          const attendance = await one(
            `SELECT id FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date = $2::date`,
            [row.id, today]
          );
          if (!attendance) {
            const dayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
            const reminded = await one(
              `SELECT id FROM ${tbl('notifications')} WHERE employee_pk = $1::uuid AND type = 'attendance' AND created_at >= $2::timestamptz LIMIT 1`,
              [row.id, dayStart]
            );
            if (!reminded) {
              await store.notify(row.id, {
                type: 'attendance',
                title: 'Attendance reminder',
                body: "You haven't clocked in today. Open Attendance and clock in when your shift begins.",
                data: { screen: 'Attendance' }
              });
            }
          }
        } catch (err) {
          console.error('[echo-employee] attendance reminder failed:', err.message);
        }

        const unread = await store.unreadCount(row.id);
        return {
          body: {
            success: true,
            token,
            expiresAt: expiresAt.toISOString(),
            employee: serializeEmployee(row),
            permissions: permissionsFor(row.role),
            unreadNotifications: unread
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/auth/logout',
      handler: async (ctx) => {
        await q(`DELETE FROM ${tbl('sessions')} WHERE id = $1::uuid`, [ctx.auth.sessionId]);
        await store.logActivity({ employee: ctx.auth.employee, action: 'auth.logout', entityType: 'employee', entityId: ctx.auth.employee.id });
        return { body: { success: true } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/auth/me',
      handler: async (ctx) => {
        const row = await loadEmployeeRow(ctx.auth.employee.id);
        if (!row || !row.is_active) fail(401, 'SESSION_INVALID', 'Your session is no longer valid. Please sign in again.');
        return {
          body: {
            success: true,
            employee: serializeEmployee(row),
            permissions: permissionsFor(row.role),
            unreadNotifications: await store.unreadCount(row.id),
            serverTime: new Date().toISOString(),
            sessionExpiresAt: ctx.auth.expiresAt
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/auth/change-password',
      handler: async (ctx) => {
        const currentPassword = sec.str(ctx.body.currentPassword, 'Current password', { min: 1, max: 200, trim: false });
        const newPassword = sec.validatePassword(ctx.body.newPassword, 'New password');
        const row = await loadEmployeeRow(ctx.auth.employee.id);
        if (!row) fail(401, 'SESSION_INVALID', 'Your session is no longer valid. Please sign in again.');

        const ok = await sec.verifyPassword(currentPassword, row.password_hash);
        if (!ok) fail(400, 'INVALID_PASSWORD', 'Your current password is incorrect.');
        if (await sec.verifyPassword(newPassword, row.password_hash)) {
          fail(400, 'PASSWORD_UNCHANGED', 'Your new password must be different from your current password.');
        }

        const hash = await sec.hashPassword(newPassword);
        const now = new Date().toISOString();
        await q(
          `UPDATE ${tbl('employees')} SET password_hash = $1, must_change_password = FALSE, updated_at = $2::timestamptz WHERE id = $3::uuid`,
          [hash, now, row.id]
        );
        // Sign out every other device; keep the current session alive.
        await q(`DELETE FROM ${tbl('sessions')} WHERE employee_pk = $1::uuid AND id <> $2::uuid`, [row.id, ctx.auth.sessionId]);
        await q(
          `UPDATE ${tbl('password_reset_requests')} SET status = 'completed', resolved_at = $1::timestamptz
           WHERE employee_pk = $2::uuid AND status IN ('pending','code_issued')`,
          [now, row.id]
        );
        await store.logActivity({ employee: ctx.auth.employee, action: 'auth.password_changed', entityType: 'employee', entityId: row.id });

        const refreshed = await loadEmployeeRow(row.id);
        return {
          body: {
            success: true,
            message: 'Your password has been updated. Other devices have been signed out.',
            employee: serializeEmployee(refreshed)
          }
        };
      }
    },

    /* --------------------------- forgot / reset --------------------------- */
    {
      method: 'POST',
      path: '/api/employee/auth/forgot-password',
      public: true,
      handler: async (ctx) => {
        const employeeId = normalizeEmployeeId(sec.str(ctx.body.employeeId, 'Employee ID', { min: 3, max: 32 }));
        const key = `${ctx.ip}|${employeeId}`;
        const wait = forgotLimiter.retryAfter(key);
        if (wait > 0) {
          fail(429, 'RATE_LIMITED', 'Too many reset requests. Please wait a few minutes and try again.', { retryAfter: wait });
        }
        forgotLimiter.hit(key);

        const genericMessage =
          'If this Employee ID belongs to an active account, a password reset request has been sent to your administrator. Ask them for your one-time reset code.';

        const row = await one(`SELECT * FROM ${tbl('employees')} WHERE employee_id = $1`, [employeeId]);
        if (row && row.is_active) {
          const open = await one(
            `SELECT id FROM ${tbl('password_reset_requests')}
             WHERE employee_pk = $1::uuid AND status IN ('pending','code_issued') ORDER BY requested_at DESC LIMIT 1`,
            [row.id]
          );
          let requestId = open ? open.id : null;
          if (!open) {
            requestId = crypto.randomUUID();
            await q(
              `INSERT INTO ${tbl('password_reset_requests')} (id, employee_pk, status, requested_at, ip)
               VALUES ($1, $2::uuid, 'pending', $3::timestamptz, $4)`,
              [requestId, row.id, new Date().toISOString(), ctx.ip]
            );
          }
          // Reset requests for an Owner account are routed to Owners only.
          const approvers = await store.approverIds('employees.manage', null, row.role === 'owner' ? 'owner' : undefined);
          await store.notifyMany(approvers, {
            type: 'system',
            title: 'Password reset requested',
            body: `${row.name} (${row.employee_id}) asked to reset their password. Open Admin → Password resets to issue a one-time code.`,
            data: { screen: 'AdminPasswordResets', requestId }
          });
          await store.logActivity({
            employee: { id: row.id, name: row.name, employeeId: row.employee_id },
            action: 'auth.reset_requested',
            entityType: 'employee',
            entityId: row.id
          });
        }
        return { body: { success: true, message: genericMessage } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/auth/reset-password',
      public: true,
      handler: async (ctx) => {
        const employeeId = normalizeEmployeeId(sec.str(ctx.body.employeeId, 'Employee ID', { min: 3, max: 32 }));
        const code = sec.str(ctx.body.code, 'Reset code', { min: 6, max: 16 }).toUpperCase();
        const newPassword = sec.validatePassword(ctx.body.newPassword, 'New password');

        const wait = resetLimiter.retryAfter(ctx.ip);
        if (wait > 0) {
          fail(429, 'RATE_LIMITED', 'Too many reset attempts. Please wait a few minutes and try again.', { retryAfter: wait });
        }
        resetLimiter.hit(ctx.ip);

        const row = await one(`SELECT * FROM ${tbl('employees')} WHERE employee_id = $1`, [employeeId]);
        const invalid = () =>
          fail(400, 'INVALID_RESET_CODE', 'The reset code is invalid or has expired. Please request a new code from your administrator.');
        if (!row || !row.is_active) invalid();

        const request = await one(
          `SELECT * FROM ${tbl('password_reset_requests')}
           WHERE employee_pk = $1::uuid AND status = 'code_issued' ORDER BY requested_at DESC LIMIT 1`,
          [row.id]
        );
        if (!request || !request.code_hash || !request.code_expires_at) invalid();
        if (new Date(request.code_expires_at).getTime() <= Date.now()) {
          await q(`UPDATE ${tbl('password_reset_requests')} SET status = 'cancelled' WHERE id = $1::uuid`, [request.id]);
          invalid();
        }
        const attemptCount = Number(request.attempts || 0);
        if (attemptCount >= 5) {
          await q(`UPDATE ${tbl('password_reset_requests')} SET status = 'cancelled' WHERE id = $1::uuid`, [request.id]);
          invalid();
        }

        const candidateHash = sec.hashResetCode(row.employee_id, code);
        if (!sec.safeEqualHex(candidateHash, request.code_hash)) {
          const nextAttempts = attemptCount + 1;
          await q(
            `UPDATE ${tbl('password_reset_requests')} SET attempts = $1 WHERE id = $2::uuid`,
            [nextAttempts, request.id]
          );
          if (nextAttempts >= 5) {
            await q(`UPDATE ${tbl('password_reset_requests')} SET status = 'cancelled' WHERE id = $1::uuid`, [request.id]);
          }
          invalid();
        }

        if (await sec.verifyPassword(newPassword, row.password_hash)) {
          fail(400, 'PASSWORD_UNCHANGED', 'Your new password must be different from your current password.');
        }

        const hash = await sec.hashPassword(newPassword);
        const now = new Date().toISOString();
        await q(
          `UPDATE ${tbl('employees')} SET password_hash = $1, must_change_password = FALSE, updated_at = $2::timestamptz WHERE id = $3::uuid`,
          [hash, now, row.id]
        );
        await q(`DELETE FROM ${tbl('sessions')} WHERE employee_pk = $1::uuid`, [row.id]);
        await q(
          `UPDATE ${tbl('password_reset_requests')} SET status = 'completed', resolved_at = $1::timestamptz, code_hash = NULL
           WHERE employee_pk = $2::uuid AND status IN ('pending','code_issued')`,
          [now, row.id]
        );
        await store.logActivity({
          employee: { id: row.id, name: row.name, employeeId: row.employee_id },
          action: 'auth.password_reset',
          entityType: 'employee',
          entityId: row.id
        });
        await store.notify(row.id, {
          type: 'system',
          title: 'Password reset successful',
          body: 'Your password was reset using a one-time code. If this wasn’t you, contact your administrator immediately.',
          data: {}
        });
        return { body: { success: true, message: 'Your password has been updated. You can sign in with your new password.' } };
      }
    },

    /* ------------------------------ metadata ------------------------------- */
    {
      method: 'GET',
      path: '/api/employee/meta/roles',
      handler: async () => ({
        body: {
          success: true,
          hierarchy: HIERARCHY_LEVELS,
          groups: ROLE_GROUPS,
          roles: roleCatalog()
        }
      })
    },

    /* --------------------------- admin: employees -------------------------- */
    {
      method: 'GET',
      path: '/api/employee/admin/employees',
      permission: 'employees.view',
      handler: async (ctx) => {
        const search = (ctx.query.get('search') || '').trim().slice(0, 80);
        const role = ctx.query.get('role') || '';
        const status = ctx.query.get('status') || 'all';
        const where = [];
        const params = [];
        if (search) {
          params.push(`%${search.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
          where.push(`(employee_id ILIKE $${params.length} OR name ILIKE $${params.length} OR email ILIKE $${params.length})`);
        }
        if (role) {
          if (!isRole(role)) fail(400, 'VALIDATION_ERROR', 'Unknown role filter.');
          params.push(role);
          where.push(`role = $${params.length}`);
        }
        if (status === 'active') where.push('is_active = TRUE');
        else if (status === 'inactive') where.push('is_active = FALSE');
        const roleOrder = ROLES.map((r, index) => `WHEN '${r}' THEN ${index}`).join(' ');
        const rows = await q(
          `SELECT * FROM ${tbl('employees')} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
           ORDER BY is_active DESC, CASE role ${roleOrder} ELSE ${ROLES.length} END, name ASC`,
          params
        );
        const all = await q(`SELECT role, is_active FROM ${tbl('employees')}`, []);
        const byRole = emptyRoleCounts();
        all.forEach((r) => { byRole[r.role] = (byRole[r.role] || 0) + 1; });
        return {
          body: {
            success: true,
            employees: rows.map(serializeEmployee),
            summary: {
              total: all.length,
              active: all.filter((r) => r.is_active).length,
              inactive: all.filter((r) => !r.is_active).length,
              byRole
            }
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/admin/employees',
      permission: 'employees.manage',
      handler: async (ctx) => {
        let employeeId;
        try {
          employeeId = validateEmployeeId(ctx.body.employeeId);
        } catch (err) {
          fail(400, 'VALIDATION_ERROR', 'Employee ID must be 3–20 characters using letters, numbers, dots, dashes or underscores.');
        }
        const name = sec.str(ctx.body.name, 'Full name', { min: 2, max: 80 });
        const role = sec.oneOf(ctx.body.role, 'Role', ROLES);
        guardOwnerRole(ctx.auth.employee, role);
        const email = sec.email(ctx.body.email, 'Email', { optional: true });
        const phone = sec.phone(ctx.body.phone, 'Phone', { optional: true });

        let initialPassword = null;
        let password;
        if (ctx.body.password !== undefined && ctx.body.password !== null && ctx.body.password !== '') {
          password = sec.validatePassword(ctx.body.password, 'Initial password');
        } else {
          initialPassword = sec.generateTemporaryPassword();
          password = initialPassword;
        }

        const existing = await one(`SELECT id FROM ${tbl('employees')} WHERE employee_id = $1`, [employeeId]);
        if (existing) fail(409, 'EMPLOYEE_EXISTS', 'An employee with this Employee ID already exists.');

        const id = crypto.randomUUID();
        const hash = await sec.hashPassword(password);
        const now = new Date().toISOString();
        const inserted = await one(
          `INSERT INTO ${tbl('employees')}
            (id, employee_id, name, email, phone, role, password_hash, is_active, must_change_password, created_at, updated_at, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, TRUE, $8::timestamptz, $8::timestamptz, $9::uuid)
           RETURNING *`,
          [id, employeeId, name, email, phone, role, hash, now, ctx.auth.employee.id]
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'employee.created',
          entityType: 'employee',
          entityId: id,
          details: { employeeId, role }
        });
        await store.notify(id, {
          type: 'system',
          title: 'Welcome to ÉCHO',
          body: 'Your staff account is ready. Complete your profile by choosing a new password from Profile → Change password.',
          data: {}
        });
        return {
          status: 201,
          body: {
            success: true,
            employee: serializeEmployee(inserted),
            temporaryPassword: initialPassword
          }
        };
      }
    },
    {
      method: 'PATCH',
      path: '/api/employee/admin/employees/:id',
      permission: 'employees.manage',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Employee');
        const target = await loadEmployeeRow(id);
        if (!target) fail(404, 'NOT_FOUND', 'Employee not found.');
        guardOwnerTarget(ctx.auth.employee, target, 'manage');

        if (target.id === ctx.auth.employee.id) {
          if (ctx.body.isActive === false) fail(400, 'SELF_ACTION', 'You cannot deactivate your own account.');
          if (ctx.body.role !== undefined && ctx.body.role !== target.role) fail(400, 'SELF_ACTION', 'You cannot change your own role.');
        }

        const updates = {};
        let revokeSessions = false;
        let notifications = [];

        if (ctx.body.name !== undefined) updates.name = sec.str(ctx.body.name, 'Full name', { min: 2, max: 80 });
        if (ctx.body.email !== undefined) updates.email = sec.email(ctx.body.email, 'Email', { optional: true });
        if (ctx.body.phone !== undefined) updates.phone = sec.phone(ctx.body.phone, 'Phone', { optional: true });

        if (ctx.body.role !== undefined) {
          const role = sec.oneOf(ctx.body.role, 'Role', ROLES);
          guardOwnerRole(ctx.auth.employee, role);
          if (role !== target.role) {
            if (target.role === 'owner' && target.is_active) {
              const others = await activeOwnerCount(target.id);
              if (others === 0) fail(409, 'LAST_OWNER', 'At least one active Owner account is required.');
            }
            updates.role = role;
            revokeSessions = true;
            notifications.push({
              type: 'system',
              title: 'Your role was updated',
              body: `An administrator changed your role. Sign in again to continue with your new access.`,
              data: {}
            });
          }
        }

        if (ctx.body.isActive !== undefined) {
          const isActive = sec.bool(ctx.body.isActive, 'Active status');
          if (isActive !== Boolean(target.is_active)) {
            if (!isActive && target.role === 'owner' && target.is_active) {
              const others = await activeOwnerCount(target.id);
              if (others === 0) fail(409, 'LAST_OWNER', 'At least one active Owner account is required.');
            }
            updates.is_active = isActive;
            if (!isActive) {
              revokeSessions = true;
            } else {
              notifications.push({
                type: 'system',
                title: 'Account reactivated',
                body: 'Your ÉCHO staff account has been reactivated. Welcome back.',
                data: {}
              });
            }
          }
        }

        if (!Object.keys(updates).length) {
          return { body: { success: true, employee: serializeEmployee(target), changed: false } };
        }

        updates.updated_at = new Date().toISOString();
        const setSql = [];
        const params = [];
        Object.entries(updates).forEach(([column, value]) => {
          params.push(value);
          setSql.push(`${column} = $${params.length}`);
        });
        params.push(id);
        const updated = await one(
          `UPDATE ${tbl('employees')} SET ${setSql.join(', ')} WHERE id = $${params.length}::uuid RETURNING *`,
          params
        );
        if (revokeSessions) {
          await q(`DELETE FROM ${tbl('sessions')} WHERE employee_pk = $1::uuid`, [id]);
        }
        // Notify only if the account is active (or was just reactivated).
        if (updated.is_active) {
          for (const payload of notifications) await store.notify(id, payload);
        }
        const changed = Object.keys(updates).filter((k) => k !== 'updated_at');
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'employee.updated',
          entityType: 'employee',
          entityId: id,
          details: { employeeId: target.employee_id, fields: changed }
        });
        return { body: { success: true, employee: serializeEmployee(updated), changed: true } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/admin/employees/:id/reset-password',
      permission: 'employees.manage',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Employee');
        const target = await loadEmployeeRow(id);
        if (!target) fail(404, 'NOT_FOUND', 'Employee not found.');
        guardOwnerTarget(ctx.auth.employee, target, 'reset the password for');
        if (target.id === ctx.auth.employee.id) {
          fail(400, 'SELF_ACTION', 'Use Change password in your profile to update your own password.');
        }
        const temporaryPassword = sec.generateTemporaryPassword();
        const hash = await sec.hashPassword(temporaryPassword);
        const now = new Date().toISOString();
        await q(
          `UPDATE ${tbl('employees')} SET password_hash = $1, must_change_password = TRUE, updated_at = $2::timestamptz WHERE id = $3::uuid`,
          [hash, now, id]
        );
        await q(`DELETE FROM ${tbl('sessions')} WHERE employee_pk = $1::uuid`, [id]);
        await q(
          `UPDATE ${tbl('password_reset_requests')} SET status = 'completed', resolved_at = $1::timestamptz, resolved_by = $2::uuid, code_hash = NULL
           WHERE employee_pk = $3::uuid AND status IN ('pending','code_issued')`,
          [now, ctx.auth.employee.id, id]
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'employee.password_reset_by_admin',
          entityType: 'employee',
          entityId: id,
          details: { employeeId: target.employee_id }
        });
        if (target.is_active) {
          await store.notify(id, {
            type: 'system',
            title: 'Temporary password issued',
            body: 'An administrator reset your password. Sign in with the temporary password you were given and choose a new one.',
            data: {}
          });
        }
        return { body: { success: true, employeeId: target.employee_id, temporaryPassword } };
      }
    },

    /* ------------------------ admin: password resets ----------------------- */
    {
      method: 'GET',
      path: '/api/employee/admin/password-resets',
      permission: 'employees.manage',
      handler: async (ctx) => {
        const status = ctx.query.get('status') || 'open';
        let where = "r.status IN ('pending','code_issued')";
        if (status === 'all') where = 'TRUE';
        else if (status !== 'open') where = "r.status IN ('completed','cancelled')";
        // Non-Owner administrators never see Owner password-reset requests.
        if (!isOwner(ctx.auth.employee)) where = `(${where}) AND e.role <> 'owner'`;
        const rows = await q(
          `SELECT r.id, r.status, r.requested_at, r.resolved_at, r.code_expires_at, r.attempts,
                  e.id AS employee_pk, e.employee_id, e.name AS employee_name, e.role AS employee_role, e.is_active
           FROM ${tbl('password_reset_requests')} r
           JOIN ${tbl('employees')} e ON e.id = r.employee_pk
           WHERE ${where}
           ORDER BY r.requested_at DESC LIMIT 60`,
          []
        );
        return {
          body: {
            success: true,
            requests: rows.map((r) => ({
              id: r.id,
              employeeId: r.employee_id,
              employeeName: r.employee_name,
              employeeRole: r.employee_role,
              employeeActive: Boolean(r.is_active),
              status: r.status,
              requestedAt: sec.toIso(r.requested_at),
              resolvedAt: sec.toIso(r.resolved_at),
              codeExpiresAt: sec.toIso(r.code_expires_at),
              attempts: Number(r.attempts || 0)
            }))
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/admin/password-resets/:id/code',
      permission: 'employees.manage',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Reset request');
        const request = await one(
          `SELECT r.*, e.employee_id, e.name AS employee_name, e.role AS employee_role, e.is_active
           FROM ${tbl('password_reset_requests')} r JOIN ${tbl('employees')} e ON e.id = r.employee_pk
           WHERE r.id = $1::uuid`,
          [id]
        );
        if (!request) fail(404, 'NOT_FOUND', 'Reset request not found.');
        if (request.employee_role === 'owner' && !isOwner(ctx.auth.employee)) {
          fail(403, 'FORBIDDEN', 'Only an Owner can issue a reset code for an Owner account.');
        }
        if (!['pending', 'code_issued'].includes(request.status)) {
          fail(409, 'RESET_CLOSED', 'This reset request is already closed.');
        }
        if (!request.is_active) fail(409, 'ACCOUNT_INACTIVE', 'This employee account is deactivated.');

        const code = sec.generateResetCode();
        const expiresAt = new Date(Date.now() + RESET_CODE_TTL_MS);
        await q(
          `UPDATE ${tbl('password_reset_requests')}
           SET status = 'code_issued', code_hash = $1, code_expires_at = $2::timestamptz, attempts = 0, resolved_by = $3::uuid
           WHERE id = $4::uuid`,
          [sec.hashResetCode(request.employee_id, code), expiresAt.toISOString(), ctx.auth.employee.id, id]
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'employee.reset_code_issued',
          entityType: 'employee',
          entityId: request.employee_pk,
          details: { employeeId: request.employee_id, requestId: id }
        });
        return {
          body: {
            success: true,
            requestId: id,
            employeeId: request.employee_id,
            employeeName: request.employee_name,
            code,
            expiresAt: expiresAt.toISOString(),
            message: 'Share this one-time code with the employee privately. It expires in 30 minutes.'
          }
        };
      }
    }
  ];
};
