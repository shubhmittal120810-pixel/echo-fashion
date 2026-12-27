'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { hasPermission, ROLE_GROUPS, ROLE_GROUP_OF, emptyRoleCounts } = require('../permissions');
const { serializeNotification, serializeEmployee } = require('../store');
const { serializeAttendance } = require('./attendance');
const { computeOrderStats, OPEN_STATUSES } = require('./orders');

const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };

function serializeAnnouncement(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    priority: row.priority,
    authorName: row.author_name || 'ÉCHO',
    isActive: Boolean(row.is_active),
    createdAt: sec.toIso(row.created_at),
    expiresAt: sec.toIso(row.expires_at)
  };
}

function serializeActivity(row) {
  return {
    id: row.id,
    actorName: row.actor_name || 'System',
    actorEmployeeId: row.actor_employee_id || null,
    action: row.action,
    entityType: row.entity_type || null,
    entityId: row.entity_id || null,
    details: row.details || {},
    createdAt: sec.toIso(row.created_at)
  };
}

function overlapDays(startA, endA, startB, endB) {
  const a = startA > startB ? startA : startB;
  const b = endA < endB ? endA : endB;
  return a > b ? 0 : sec.daysInclusive(a, b);
}

module.exports = function contentRoutes(app) {
  const { store, config, downloadPage, helpers } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  async function inventorySnapshot() {
    const products = await q(`SELECT id, low_stock_threshold, is_active FROM ${tbl('products')}`, []);
    const variants = await q(`SELECT product_id, stock FROM ${tbl('product_variants')}`, []);
    const byProduct = new Map();
    variants.forEach((v) => {
      if (!byProduct.has(v.product_id)) byProduct.set(v.product_id, []);
      byProduct.get(v.product_id).push(Number(v.stock));
    });
    let totalProducts = 0;
    let totalUnits = 0;
    let lowStockProducts = 0;
    let outOfStockProducts = 0;
    products.forEach((p) => {
      if (!p.is_active) return;
      totalProducts += 1;
      const stocks = byProduct.get(p.id) || [];
      const total = stocks.reduce((s, n) => s + n, 0);
      totalUnits += total;
      const threshold = Number(p.low_stock_threshold);
      if (total === 0) outOfStockProducts += 1;
      else if (stocks.some((n) => n <= threshold)) lowStockProducts += 1;
    });
    return { totalProducts, totalUnits, lowStockProducts, outOfStockProducts };
  }

  async function taskSnapshot() {
    const today = sec.istDateStr();
    const month = today.slice(0, 7);
    const rows = await q(`SELECT status, due_date, completed_at FROM ${tbl('tasks')}`, []);
    let open = 0;
    let pending = 0;
    let inProgress = 0;
    let overdue = 0;
    let completedThisMonth = 0;
    rows.forEach((t) => {
      const due = t.due_date ? sec.dateOnly(t.due_date) : null;
      if (t.status === 'pending') { pending += 1; open += 1; }
      if (t.status === 'in_progress') { inProgress += 1; open += 1; }
      if (['pending', 'in_progress'].includes(t.status) && due && due < today) overdue += 1;
      if (t.status === 'completed' && t.completed_at && sec.istDateStr(t.completed_at).slice(0, 7) === month) completedThisMonth += 1;
    });
    return { total: rows.length, open, pending, inProgress, overdue, completedThisMonth };
  }

  return [
    /* ----------------------------- notifications ---------------------------- */
    {
      method: 'GET',
      path: '/api/employee/notifications',
      handler: async (ctx) => {
        const limit = sec.int(ctx.query.get('limit') || 40, 'Limit', { min: 1, max: 100 });
        const unreadOnly = ctx.query.get('unread') === 'true';
        const rows = await q(
          `SELECT * FROM ${tbl('notifications')} WHERE employee_pk = $1::uuid ${unreadOnly ? 'AND is_read = FALSE' : ''}
           ORDER BY created_at DESC LIMIT $2::int`,
          [ctx.auth.employee.id, limit]
        );
        return {
          body: {
            success: true,
            notifications: rows.map(serializeNotification),
            unreadCount: await store.unreadCount(ctx.auth.employee.id)
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/notifications/read-all',
      handler: async (ctx) => {
        const rows = await q(
          `UPDATE ${tbl('notifications')} SET is_read = TRUE WHERE employee_pk = $1::uuid AND is_read = FALSE RETURNING id`,
          [ctx.auth.employee.id]
        );
        return { body: { success: true, updated: rows.length, unreadCount: 0 } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/notifications/:id/read',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Notification');
        const row = await one(
          `UPDATE ${tbl('notifications')} SET is_read = TRUE WHERE id = $1::uuid AND employee_pk = $2::uuid RETURNING id`,
          [id, ctx.auth.employee.id]
        );
        if (!row) fail(404, 'NOT_FOUND', 'Notification not found.');
        return { body: { success: true, unreadCount: await store.unreadCount(ctx.auth.employee.id) } };
      }
    },

    /* ----------------------------- announcements ---------------------------- */
    {
      method: 'GET',
      path: '/api/employee/announcements',
      handler: async () => {
        const rows = await q(
          `SELECT a.*, e.name AS author_name FROM ${tbl('announcements')} a
           LEFT JOIN ${tbl('employees')} e ON e.id = a.published_by
           WHERE a.is_active = TRUE AND (a.expires_at IS NULL OR a.expires_at > $1::timestamptz)
           ORDER BY a.created_at DESC LIMIT 30`,
          [new Date().toISOString()]
        );
        return { body: { success: true, announcements: rows.map(serializeAnnouncement) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/announcements',
      permission: 'announcements.publish',
      handler: async (ctx) => {
        const title = sec.str(ctx.body.title, 'Title', { min: 3, max: 120 });
        const body = sec.str(ctx.body.body, 'Message', { min: 3, max: 2000 });
        const priority = sec.oneOf(ctx.body.priority || 'normal', 'Priority', ['normal', 'important', 'urgent']);
        const expiresAt = sec.isoDateTime(ctx.body.expiresAt, 'Expiry', { optional: true });
        if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) {
          fail(400, 'VALIDATION_ERROR', 'Expiry must be in the future.');
        }
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await q(
          `INSERT INTO ${tbl('announcements')} (id, title, body, priority, published_by, is_active, created_at, expires_at)
           VALUES ($1, $2, $3, $4, $5::uuid, TRUE, $6::timestamptz, $7::timestamptz)`,
          [id, title, body, priority, ctx.auth.employee.id, now, expiresAt]
        );
        const employees = await q(`SELECT id FROM ${tbl('employees')} WHERE is_active = TRUE AND id <> $1::uuid`, [ctx.auth.employee.id]);
        await store.notifyMany(
          employees.map((e) => e.id),
          {
            type: 'announcement',
            title: `Announcement: ${title}`,
            body: body.length > 240 ? `${body.slice(0, 237)}…` : body,
            data: { screen: 'Announcements', announcementId: id }
          }
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'announcement.published',
          entityType: 'announcement',
          entityId: id,
          details: { title, priority }
        });
        const row = await one(
          `SELECT a.*, e.name AS author_name FROM ${tbl('announcements')} a LEFT JOIN ${tbl('employees')} e ON e.id = a.published_by WHERE a.id = $1::uuid`,
          [id]
        );
        return { status: 201, body: { success: true, announcement: serializeAnnouncement(row) } };
      }
    },
    {
      method: 'DELETE',
      path: '/api/employee/announcements/:id',
      permission: 'announcements.publish',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Announcement');
        const row = await one(`UPDATE ${tbl('announcements')} SET is_active = FALSE WHERE id = $1::uuid RETURNING id, title`, [id]);
        if (!row) fail(404, 'NOT_FOUND', 'Announcement not found.');
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'announcement.archived',
          entityType: 'announcement',
          entityId: id,
          details: { title: row.title }
        });
        return { body: { success: true } };
      }
    },

    /* -------------------------------- dashboard ------------------------------ */
    {
      method: 'GET',
      path: '/api/employee/dashboard',
      handler: async (ctx) => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const month = today.slice(0, 7);
        const { start: monthStart, end: monthEnd } = sec.monthRange(month);
        const me = ctx.auth.employee;
        const role = me.role;

        const [attToday, attMonth, allLeaves, taskRows, recentNotifications, unread, latestAnnouncement] = await Promise.all([
          one(`SELECT * FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date = $2::date`, [me.id, today]),
          q(`SELECT clock_in_at, clock_out_at, is_late, work_date FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date >= $2::date AND work_date <= $3::date`, [me.id, monthStart, monthEnd]),
          q(`SELECT * FROM ${tbl('leave_requests')} WHERE employee_pk = $1::uuid ORDER BY created_at DESC LIMIT 100`, [me.id]),
          q(`SELECT * FROM ${tbl('tasks')} WHERE assigned_to = $1::uuid AND status <> 'cancelled'`, [me.id]),
          q(`SELECT * FROM ${tbl('notifications')} WHERE employee_pk = $1::uuid ORDER BY created_at DESC LIMIT 5`, [me.id]),
          store.unreadCount(me.id),
          one(
            `SELECT a.*, e.name AS author_name FROM ${tbl('announcements')} a LEFT JOIN ${tbl('employees')} e ON e.id = a.published_by
             WHERE a.is_active = TRUE AND (a.expires_at IS NULL OR a.expires_at > $1::timestamptz) ORDER BY a.created_at DESC LIMIT 1`,
            [now.toISOString()]
          )
        ]);

        // Attendance summary for the current month.
        let totalMinutes = 0;
        attMonth.forEach((r) => {
          if (r.clock_out_at) totalMinutes += sec.minutesBetween(r.clock_in_at, r.clock_out_at);
        });
        const leaveDaysThisMonth = allLeaves
          .filter((l) => l.status === 'approved')
          .reduce((sum, l) => sum + overlapDays(sec.dateOnly(l.start_date), sec.dateOnly(l.end_date), monthStart, monthEnd), 0);

        const pendingLeaves = allLeaves.filter((l) => l.status === 'pending').length;
        const upcomingLeaveRow = allLeaves
          .filter((l) => l.status === 'approved' && sec.dateOnly(l.end_date) >= today)
          .sort((a, b) => (sec.dateOnly(a.start_date) < sec.dateOnly(b.start_date) ? -1 : 1))[0];

        // Tasks.
        const todayStr = today;
        const taskView = taskRows.map((t) => {
          const dueDate = t.due_date ? sec.dateOnly(t.due_date) : null;
          return {
            id: t.id,
            title: t.title,
            priority: t.priority,
            status: t.status,
            dueDate,
            overdue: Boolean(['pending', 'in_progress'].includes(t.status) && dueDate && dueDate < todayStr)
          };
        });
        const openTasks = taskView.filter((t) => ['pending', 'in_progress'].includes(t.status));
        const upcomingTasks = openTasks
          .sort((a, b) => {
            if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
            if (a.dueDate && !b.dueDate) return -1;
            if (!a.dueDate && b.dueDate) return 1;
            return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
          })
          .slice(0, 4);

        const workSummary = {
          presentDaysThisMonth: attMonth.length,
          lateDaysThisMonth: attMonth.filter((r) => r.is_late).length,
          totalMinutesThisMonth: totalMinutes,
          leaveDaysThisMonth,
          pendingLeaveRequests: pendingLeaves,
          upcomingLeave: upcomingLeaveRow
            ? {
                id: upcomingLeaveRow.id,
                leaveType: upcomingLeaveRow.leave_type,
                startDate: sec.dateOnly(upcomingLeaveRow.start_date),
                endDate: sec.dateOnly(upcomingLeaveRow.end_date),
                days: Number(upcomingLeaveRow.days)
              }
            : null,
          pendingTasks: taskView.filter((t) => t.status === 'pending').length,
          inProgressTasks: taskView.filter((t) => t.status === 'in_progress').length,
          overdueTasks: taskView.filter((t) => t.overdue).length,
          completedTasksThisMonth: taskRows.filter(
            (t) => t.status === 'completed' && t.completed_at && sec.istDateStr(t.completed_at).slice(0, 7) === month
          ).length
        };

        if (hasPermission(role, 'inventory.view')) {
          Object.assign(workSummary, await inventorySnapshot());
          if (hasPermission(role, 'inventory.approve')) {
            const s = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending'`, []);
            const d = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending'`, []);
            workSummary.pendingStockApprovals = s.n;
            workSummary.pendingDamageApprovals = d.n;
          } else {
            const s = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending' AND requested_by = $1::uuid`, [me.id]);
            const d = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending' AND reported_by = $1::uuid`, [me.id]);
            workSummary.myPendingInventoryRequests = s.n + d.n;
          }
        }
        if (hasPermission(role, 'orders.view')) {
          const statusRows = await q(`SELECT status, COUNT(*)::int AS n FROM ${tbl('orders')} GROUP BY status`, []);
          const countOf = (s) => (statusRows.find((r) => r.status === s) || { n: 0 }).n;
          const todayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
          const todayOrders = await one(`SELECT COUNT(*)::int AS n, COALESCE(SUM(total_amount), 0)::float8 AS value FROM ${tbl('orders')} WHERE placed_at >= $1::timestamptz`, [todayStart]);
          workSummary.openOrders = OPEN_STATUSES.reduce((sum, s) => sum + countOf(s), 0);
          workSummary.pendingOrders = countOf('pending');
          workSummary.completedOrders = countOf('delivered');
          workSummary.todayOrders = todayOrders.n;
          workSummary.todayOrderValue = sec.round2(todayOrders.value);
        }
        if (hasPermission(role, 'stats.view')) {
          const emp = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('employees')} WHERE is_active = TRUE`, []);
          const onLeave = await one(
            `SELECT COUNT(DISTINCT employee_pk)::int AS n FROM ${tbl('leave_requests')} WHERE status = 'approved' AND start_date <= $1::date AND end_date >= $1::date`,
            [today]
          );
          const pendingStock = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending'`, []);
          const pendingDamage = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending'`, []);
          workSummary.activeEmployees = emp.n;
          workSummary.onLeaveToday = onLeave.n;
          workSummary.pendingLeaveApprovals = pendingLeaves;
          workSummary.pendingStockApprovals = pendingStock.n;
          workSummary.pendingDamageApprovals = pendingDamage.n;
        }

        return {
          body: {
            success: true,
            serverTime: now.toISOString(),
            today,
            shiftStart: config.shiftStart,
            lateGraceMinutes: config.lateGraceMinutes,
            employee: serializeEmployee(me.raw),
            attendance: serializeAttendance(attToday, today, now),
            attendanceSummary: {
              presentDays: attMonth.length,
              lateDays: attMonth.filter((r) => r.is_late).length,
              totalMinutes,
              leaveDays: leaveDaysThisMonth
            },
            tasks: {
              upcoming: upcomingTasks,
              openCount: openTasks.length,
              overdueCount: taskView.filter((t) => t.overdue).length,
              completedThisMonth: workSummary.completedTasksThisMonth
            },
            leaves: {
              pending: pendingLeaves,
              upcoming: workSummary.upcomingLeave
            },
            notifications: {
              unreadCount: unread,
              recent: recentNotifications.map(serializeNotification)
            },
            announcement: serializeAnnouncement(latestAnnouncement),
            workSummary
          }
        };
      }
    },

    /* ---------------------------- admin: overview --------------------------- */
    {
      method: 'GET',
      path: '/api/employee/admin/overview',
      permission: 'stats.view',
      handler: async () => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const employees = await q(`SELECT role, is_active FROM ${tbl('employees')}`, []);
        const byRole = emptyRoleCounts();
        const byGroup = Object.fromEntries(ROLE_GROUPS.map((group) => [group.key, 0]));
        employees.forEach((e) => {
          byRole[e.role] = (byRole[e.role] || 0) + 1;
          const group = ROLE_GROUP_OF[e.role];
          if (group) byGroup[group] += 1;
        });
        const roleGroups = ROLE_GROUPS.map((group) => ({
          key: group.key,
          label: group.label,
          count: byGroup[group.key] || 0
        }));
        const activeCount = employees.filter((e) => e.is_active).length;

        const attendanceToday = await q(
          `SELECT a.employee_pk, a.is_late FROM ${tbl('attendance')} a JOIN ${tbl('employees')} e ON e.id = a.employee_pk WHERE a.work_date = $1::date AND e.is_active = TRUE`,
          [today]
        );
        const leaveRows = await q(
          `SELECT l.employee_pk, l.status FROM ${tbl('leave_requests')} l JOIN ${tbl('employees')} e ON e.id = l.employee_pk WHERE e.is_active = TRUE`,
          []
        );
        const onLeaveToday = await one(
          `SELECT COUNT(DISTINCT l.employee_pk)::int AS n FROM ${tbl('leave_requests')} l JOIN ${tbl('employees')} e ON e.id = l.employee_pk
           WHERE e.is_active = TRUE AND l.status = 'approved' AND l.start_date <= $1::date AND l.end_date >= $1::date`,
          [today]
        );
        const present = attendanceToday.length;
        const late = attendanceToday.filter((a) => a.is_late).length;
        const onLeave = onLeaveToday ? onLeaveToday.n : 0;

        const inventory = await inventorySnapshot();
        const pendingStock = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('stock_requests')} WHERE status = 'pending'`, []);
        const pendingDamage = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('damage_reports')} WHERE status = 'pending'`, []);
        const orders = await computeOrderStats(store);
        const tasks = await taskSnapshot();
        const activity = await q(`SELECT * FROM ${tbl('activity_log')} ORDER BY created_at DESC LIMIT 8`, []);
        const announcements = await q(
          `SELECT a.*, e.name AS author_name FROM ${tbl('announcements')} a LEFT JOIN ${tbl('employees')} e ON e.id = a.published_by
           WHERE a.is_active = TRUE AND (a.expires_at IS NULL OR a.expires_at > $1::timestamptz) ORDER BY a.created_at DESC LIMIT 2`,
          [now.toISOString()]
        );
        const resets = await one(`SELECT COUNT(*)::int AS n FROM ${tbl('password_reset_requests')} WHERE status IN ('pending','code_issued')`, []);

        return {
          body: {
            success: true,
            generatedAt: now.toISOString(),
            today,
            overview: {
              employees: {
                total: employees.length,
                active: activeCount,
                inactive: employees.length - activeCount,
                byRole,
                byGroup,
                roleGroups
              },
              attendanceToday: {
                totalActive: activeCount,
                present,
                late,
                onLeave,
                absent: Math.max(0, activeCount - present - onLeave)
              },
              leaves: {
                pending: leaveRows.filter((l) => l.status === 'pending').length,
                approved: leaveRows.filter((l) => l.status === 'approved').length,
                rejected: leaveRows.filter((l) => l.status === 'rejected').length
              },
              inventory: {
                ...inventory,
                pendingStockRequests: pendingStock.n,
                pendingDamageReports: pendingDamage.n
              },
              orders,
              tasks,
              passwordResets: { pending: resets.n },
              recentActivity: activity.map(serializeActivity),
              announcements: announcements.map(serializeAnnouncement)
            }
          }
        };
      }
    },

    /* ---------------------------- admin: activity --------------------------- */
    {
      method: 'GET',
      path: '/api/employee/admin/activity',
      permission: 'activity.view',
      handler: async (ctx) => {
        const limit = sec.int(ctx.query.get('limit') || 60, 'Limit', { min: 1, max: 150 });
        const employeeId = ctx.query.get('employeeId') ? sec.uuid(ctx.query.get('employeeId'), 'Employee') : null;
        const rows = await q(
          `SELECT * FROM ${tbl('activity_log')} WHERE ($1::uuid IS NULL OR employee_pk = $1::uuid) ORDER BY created_at DESC LIMIT $2::int`,
          [employeeId, limit]
        );
        return { body: { success: true, activities: rows.map(serializeActivity) } };
      }
    },

    /* -------------------------- app release / download ---------------------- */
    {
      method: 'GET',
      path: '/api/employee/app/release',
      permission: 'app.download',
      handler: async (ctx) => {
        const origin = helpers.getOrigin(ctx.req);
        return { body: { success: true, release: downloadPage.releaseInfo(origin) } };
      }
    }
  ];
};
