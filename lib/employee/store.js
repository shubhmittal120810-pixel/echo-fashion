'use strict';

const crypto = require('crypto');
const { hasPermission, ROLES, ROLE_LABELS } = require('./permissions');
const sec = require('./security');

const NOTIFICATION_TYPES = ['task', 'attendance', 'leave', 'order', 'inventory', 'announcement', 'system'];

function createStore({ sql, config }) {
  const schema = config.schema;
  const q = (text, params) => sql.query(text, params || []);
  const one = async (text, params) => {
    const rows = await q(text, params);
    return rows[0] || null;
  };
  const tbl = (name) => `"${schema}"."${config.tablePrefix}${name}"`;
  const employeesTable = `${config.tablePrefix}employees`;
  const roleCheckSql = ROLES.map((role) => `'${role}'`).join(', ');

  let readyPromise = null;

  function ddlStatements() {
    const t = tbl;
    return [
      `CREATE TABLE IF NOT EXISTS ${t('employees')} (
        id UUID PRIMARY KEY,
        employee_id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        email TEXT,
        phone TEXT,
        role TEXT NOT NULL CHECK (role IN (${roleCheckSql})),
        password_hash TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by UUID
      )`,
      `CREATE TABLE IF NOT EXISTS ${t('sessions')} (
        id UUID PRIMARY KEY,
        employee_pk UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        last_seen_at TIMESTAMPTZ,
        ip TEXT,
        user_agent TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}sessions_employee_idx" ON ${t('sessions')} (employee_pk)`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}sessions_expires_idx" ON ${t('sessions')} (expires_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('password_reset_requests')} (
        id UUID PRIMARY KEY,
        employee_pk UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('pending','code_issued','completed','cancelled')),
        requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved_at TIMESTAMPTZ,
        resolved_by UUID,
        code_hash TEXT,
        code_expires_at TIMESTAMPTZ,
        attempts INTEGER NOT NULL DEFAULT 0,
        ip TEXT
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}reset_employee_idx" ON ${t('password_reset_requests')} (employee_pk, requested_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('attendance')} (
        id UUID PRIMARY KEY,
        employee_pk UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        work_date DATE NOT NULL,
        clock_in_at TIMESTAMPTZ NOT NULL,
        clock_out_at TIMESTAMPTZ,
        is_late BOOLEAN NOT NULL DEFAULT FALSE,
        late_minutes INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present','late')),
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (employee_pk, work_date)
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}attendance_date_idx" ON ${t('attendance')} (work_date)`,
      `CREATE TABLE IF NOT EXISTS ${t('leave_requests')} (
        id UUID PRIMARY KEY,
        employee_pk UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        leave_type TEXT NOT NULL CHECK (leave_type IN ('casual','sick','earned','unpaid')),
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        days INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
        reviewed_by UUID,
        reviewed_at TIMESTAMPTZ,
        review_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}leave_employee_idx" ON ${t('leave_requests')} (employee_pk, created_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('products')} (
        id UUID PRIMARY KEY,
        sku TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Apparel',
        description TEXT NOT NULL DEFAULT '',
        price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
        image_url TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
        created_by UUID,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS ${t('product_variants')} (
        id UUID PRIMARY KEY,
        product_id UUID NOT NULL REFERENCES ${t('products')}(id) ON DELETE CASCADE,
        size TEXT NOT NULL,
        color TEXT NOT NULL,
        color_hex TEXT,
        stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (product_id, size, color)
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}variants_product_idx" ON ${t('product_variants')} (product_id)`,
      `CREATE TABLE IF NOT EXISTS ${t('stock_requests')} (
        id UUID PRIMARY KEY,
        product_id UUID NOT NULL REFERENCES ${t('products')}(id) ON DELETE CASCADE,
        variant_id UUID NOT NULL REFERENCES ${t('product_variants')}(id) ON DELETE CASCADE,
        current_stock INTEGER NOT NULL,
        requested_stock INTEGER NOT NULL CHECK (requested_stock >= 0),
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
        requested_by UUID NOT NULL REFERENCES ${t('employees')}(id),
        reviewed_by UUID,
        reviewed_at TIMESTAMPTZ,
        review_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}stock_requests_status_idx" ON ${t('stock_requests')} (status, created_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('damage_reports')} (
        id UUID PRIMARY KEY,
        product_id UUID NOT NULL REFERENCES ${t('products')}(id) ON DELETE CASCADE,
        variant_id UUID NOT NULL REFERENCES ${t('product_variants')}(id) ON DELETE CASCADE,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        reason TEXT NOT NULL,
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
        reported_by UUID NOT NULL REFERENCES ${t('employees')}(id),
        reviewed_by UUID,
        reviewed_at TIMESTAMPTZ,
        review_note TEXT,
        stock_before INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}damage_status_idx" ON ${t('damage_reports')} (status, created_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('orders')} (
        id UUID PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        customer_name TEXT NOT NULL,
        customer_phone TEXT NOT NULL,
        customer_email TEXT,
        shipping_address TEXT,
        city TEXT,
        state TEXT,
        pincode TEXT,
        total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('prepaid','cod','other')),
        payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','refunded')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','processing','packed','shipped','delivered','cancelled','returned')),
        source TEXT NOT NULL DEFAULT 'other' CHECK (source IN ('website','instagram','whatsapp','store','phone','other')),
        notes TEXT,
        placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by UUID,
        status_updated_by UUID
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}orders_status_idx" ON ${t('orders')} (status, placed_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('order_items')} (
        id UUID PRIMARY KEY,
        order_id UUID NOT NULL REFERENCES ${t('orders')}(id) ON DELETE CASCADE,
        variant_id UUID REFERENCES ${t('product_variants')}(id) ON DELETE SET NULL,
        product_name TEXT NOT NULL,
        sku TEXT,
        size TEXT,
        color TEXT,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
        line_total NUMERIC(12,2) NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}order_items_order_idx" ON ${t('order_items')} (order_id)`,
      `CREATE TABLE IF NOT EXISTS ${t('tasks')} (
        id UUID PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
        due_date DATE,
        assigned_to UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        assigned_by UUID NOT NULL REFERENCES ${t('employees')}(id),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','cancelled')),
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}tasks_assigned_idx" ON ${t('tasks')} (assigned_to, status)`,
      `CREATE TABLE IF NOT EXISTS ${t('notifications')} (
        id UUID PRIMARY KEY,
        employee_pk UUID NOT NULL REFERENCES ${t('employees')}(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}notifications_employee_idx" ON ${t('notifications')} (employee_pk, is_read, created_at)`,
      `CREATE TABLE IF NOT EXISTS ${t('announcements')} (
        id UUID PRIMARY KEY,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','important','urgent')),
        published_by UUID REFERENCES ${t('employees')}(id) ON DELETE SET NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ
      )`,
      `CREATE TABLE IF NOT EXISTS ${t('activity_log')} (
        id UUID PRIMARY KEY,
        employee_pk UUID,
        actor_name TEXT,
        actor_employee_id TEXT,
        action TEXT NOT NULL,
        entity_type TEXT,
        entity_id TEXT,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE INDEX IF NOT EXISTS "${config.tablePrefix}activity_created_idx" ON ${t('activity_log')} (created_at)`
    ];
  }

  /**
   * Older deployments were created with a CHECK constraint that only allowed the
   * original four roles. `CREATE TABLE IF NOT EXISTS` does not update existing
   * constraints, so detect an outdated role check and rebuild it with the full
   * catalogue. Safe to run on every boot: it is a no-op once up to date.
   */
  async function ensureRoleConstraint() {
    const rows = await q(
      `SELECT c.conname, pg_get_constraintdef(c.oid) AS def
         FROM pg_constraint c
         JOIN pg_class t ON t.oid = c.conrelid
         JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE c.contype = 'c' AND n.nspname = $1 AND t.relname = $2`,
      [schema, employeesTable]
    );
    const roleChecks = rows.filter(
      (row) => /role/i.test(row.def) && (/= ANY/i.test(row.def) || /\bIN\b/i.test(row.def))
    );
    const coversAllRoles = roleChecks.some((row) => ROLES.every((role) => row.def.includes(`'${role}'`)));
    if (coversAllRoles) return;

    for (const check of roleChecks) {
      const name = String(check.conname).replace(/"/g, '""');
      await q(`ALTER TABLE ${tbl('employees')} DROP CONSTRAINT IF EXISTS "${name}"`, []);
    }
    const constraintName = `${employeesTable}_role_check`.replace(/"/g, '""');
    await q(
      `ALTER TABLE ${tbl('employees')} ADD CONSTRAINT "${constraintName}" CHECK (role IN (${roleCheckSql}))`,
      []
    );
  }

  async function bootstrapOwner() {
    const existing = await one(`SELECT id FROM ${tbl('employees')} LIMIT 1`);
    if (existing) return;
    if (!config.ownerPassword) {
      console.warn(
        '[echo-employee] No employee accounts exist yet. Set ECHO_OWNER_ID, ECHO_OWNER_NAME and ECHO_OWNER_PASSWORD in the environment to create the first Owner account.'
      );
      return;
    }
    const problem = sec.passwordProblem(config.ownerPassword);
    if (problem) {
      throw new Error(`ECHO_OWNER_PASSWORD is not acceptable: ${problem}`);
    }
    const hash = await sec.hashPassword(config.ownerPassword);
    const now = new Date().toISOString();
    await q(
      `INSERT INTO ${tbl('employees')}
        (id, employee_id, name, role, password_hash, is_active, must_change_password, created_at, updated_at)
       VALUES ($1, $2, $3, 'owner', $4, TRUE, TRUE, $5, $6)`,
      [crypto.randomUUID(), config.ownerId, config.ownerName, hash, now, now]
    );
    console.log(`[echo-employee] Bootstrapped initial Owner account (${config.ownerId}). Password change is required at first login.`);
  }

  function ready() {
    if (!sql) return Promise.reject(new Error('Employee database is not configured.'));
    if (!readyPromise) {
      readyPromise = (async () => {
        if (schema !== 'public') {
          await q(`CREATE SCHEMA IF NOT EXISTS "${schema}"`, []);
        }
        for (const statement of ddlStatements()) {
          await q(statement, []);
        }
        await ensureRoleConstraint();
        await bootstrapOwner();
      })().catch((err) => {
        readyPromise = null;
        throw err;
      });
    }
    return readyPromise;
  }

  /* ------------------------------ shared helpers ------------------------------ */
  async function notify(employeePk, payload) {
    if (!employeePk) return;
    const type = NOTIFICATION_TYPES.includes(payload.type) ? payload.type : 'system';
    const title = String(payload.title || 'ÉCHO').slice(0, 140);
    const body = String(payload.body || '').slice(0, 1000);
    await q(
      `INSERT INTO ${tbl('notifications')} (id, employee_pk, type, title, body, data, is_read, created_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, FALSE, $7)`,
      [crypto.randomUUID(), employeePk, type, title, body, JSON.stringify(payload.data || {}), new Date().toISOString()]
    );
  }

  async function notifyMany(employeePks, payload) {
    const unique = [...new Set((employeePks || []).filter(Boolean))];
    for (const pk of unique) {
      await notify(pk, payload);
    }
  }

  async function approverIds(permission, excludePk, onlyRole) {
    const rows = await q(`SELECT id, role FROM ${tbl('employees')} WHERE is_active = TRUE`, []);
    return rows
      .filter((r) => hasPermission(r.role, permission) && r.id !== excludePk && (!onlyRole || r.role === onlyRole))
      .map((r) => r.id);
  }

  async function logActivity(entry) {
    try {
      const actor = entry.employee || null;
      await q(
        `INSERT INTO ${tbl('activity_log')}
          (id, employee_pk, actor_name, actor_employee_id, action, entity_type, entity_id, details, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
        [
          crypto.randomUUID(),
          actor ? actor.id : null,
          actor ? actor.name : null,
          actor ? actor.employeeId : null,
          entry.action,
          entry.entityType || null,
          entry.entityId != null ? String(entry.entityId) : null,
          JSON.stringify(entry.details || {}),
          new Date().toISOString()
        ]
      );
    } catch (err) {
      console.error('[echo-employee] activity log failed:', err.message);
    }
  }

  async function unreadCount(employeePk) {
    const row = await one(
      `SELECT COUNT(*)::int AS n FROM ${tbl('notifications')} WHERE employee_pk = $1 AND is_read = FALSE`,
      [employeePk]
    );
    return row ? row.n : 0;
  }

  return {
    schema,
    q,
    one,
    tbl,
    ready,
    notify,
    notifyMany,
    approverIds,
    logActivity,
    unreadCount
  };
}

function serializeEmployee(row) {
  if (!row) return null;
  return {
    id: row.id,
    employeeId: row.employee_id,
    name: row.name,
    email: row.email || null,
    phone: row.phone || null,
    role: row.role,
    roleLabel: ROLE_LABELS[row.role] || row.role,
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    lastLoginAt: sec.toIso(row.last_login_at),
    createdAt: sec.toIso(row.created_at),
    updatedAt: sec.toIso(row.updated_at)
  };
}

function serializeNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data || {},
    isRead: Boolean(row.is_read),
    createdAt: sec.toIso(row.created_at)
  };
}

module.exports = { createStore, serializeEmployee, serializeNotification, NOTIFICATION_TYPES };
