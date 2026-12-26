'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { ROLE_LABELS } = require('../permissions');
const { serializeEmployee } = require('../store');

const LEAVE_TYPES = ['casual', 'sick', 'earned', 'unpaid'];

function serializeLeave(row, options) {
  const opts = options || {};
  const out = {
    id: row.id,
    leaveType: row.leave_type,
    startDate: sec.dateOnly(row.start_date),
    endDate: sec.dateOnly(row.end_date),
    days: Number(row.days),
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note || null,
    reviewedAt: sec.toIso(row.reviewed_at),
    createdAt: sec.toIso(row.created_at)
  };
  if (row.employee_id) {
    out.employee = {
      id: row.employee_pk,
      employeeId: row.employee_id,
      name: row.employee_name,
      role: row.employee_role,
      roleLabel: ROLE_LABELS[row.employee_role] || row.employee_role
    };
  }
  if (row.reviewer_name) out.reviewerName = row.reviewer_name;
  return out;
}

function serializeAttendance(row, today, now) {
  if (!row) return null;
  const date = sec.dateOnly(row.work_date);
  const clockInAt = sec.toIso(row.clock_in_at);
  const clockOutAt = sec.toIso(row.clock_out_at);
  const isToday = date === today;
  let status;
  if (clockOutAt) status = row.is_late ? 'late' : 'present';
  else status = isToday ? 'working' : 'incomplete';
  const workedMinutes = clockOutAt
    ? sec.minutesBetween(clockInAt, clockOutAt)
    : isToday
      ? sec.minutesBetween(clockInAt, now.toISOString())
      : 0;
  return {
    id: row.id,
    date,
    clockInAt,
    clockOutAt,
    isLate: Boolean(row.is_late),
    lateMinutes: Number(row.late_minutes || 0),
    status,
    isWorking: !clockOutAt && isToday,
    workedMinutes
  };
}

function leaveOverlapDays(startA, endA, startB, endB) {
  const a = startA > startB ? startA : startB;
  const b = endA < endB ? endA : endB;
  if (a > b) return 0;
  return sec.daysInclusive(a, b);
}

module.exports = function attendanceRoutes(app) {
  const { store, config } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  async function monthlySummary(employeePk, month) {
    const { start, end } = sec.monthRange(month);
    const now = new Date();
    const today = sec.istDateStr(now);
    const rows = await q(
      `SELECT * FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date >= $2::date AND work_date <= $3::date ORDER BY work_date DESC`,
      [employeePk, start, end]
    );
    const leaves = await q(
      `SELECT start_date, end_date FROM ${tbl('leave_requests')}
       WHERE employee_pk = $1::uuid AND status = 'approved' AND start_date <= $2::date AND end_date >= $3::date`,
      [employeePk, end, start]
    );
    const records = rows.map((row) => serializeAttendance(row, today, now));
    const completed = records.filter((r) => r.clockOutAt);
    const totalMinutes = completed.reduce((sum, r) => sum + r.workedMinutes, 0);
    const leaveDays = leaves.reduce(
      (sum, l) => sum + leaveOverlapDays(sec.dateOnly(l.start_date), sec.dateOnly(l.end_date), start, end),
      0
    );

    // Working days (Mon–Sat) elapsed in the month up to today (or the full month if it has ended).
    let workingDaysElapsed = 0;
    const lastDay = end < today ? end : today;
    if (lastDay >= start) {
      const [y, m, d] = start.split('-').map(Number);
      const total = sec.daysInclusive(start, end);
      for (let i = 0; i < total; i += 1) {
        const day = sec.addDaysStr(start, i);
        if (day > lastDay) break;
        const dow = new Date(Date.UTC(y, m - 1, d + i)).getUTCDay();
        if (dow !== 0) workingDaysElapsed += 1;
      }
    }

    return {
      month,
      start,
      end,
      presentDays: records.length,
      lateDays: records.filter((r) => r.isLate).length,
      completedDays: completed.length,
      totalMinutes,
      averageMinutes: completed.length ? Math.round(totalMinutes / completed.length) : 0,
      leaveDays,
      workingDaysElapsed,
      records
    };
  }

  return [
    /* ------------------------------ attendance ----------------------------- */
    {
      method: 'POST',
      path: '/api/employee/attendance/clock-in',
      handler: async (ctx) => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const existing = await one(
          `SELECT * FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date = $2::date`,
          [ctx.auth.employee.id, today]
        );
        if (existing) fail(409, 'ALREADY_CLOCKED_IN', 'You have already clocked in today.');
        const { isLate, lateMinutes } = sec.computeLateness(now, config.shiftStart, config.lateGraceMinutes);
        const inserted = await one(
          `INSERT INTO ${tbl('attendance')}
            (id, employee_pk, work_date, clock_in_at, is_late, late_minutes, status, created_at, updated_at)
           VALUES ($1, $2::uuid, $3::date, $4::timestamptz, $5, $6, $7, $4::timestamptz, $4::timestamptz)
           RETURNING *`,
          [crypto.randomUUID(), ctx.auth.employee.id, today, now.toISOString(), isLate, lateMinutes, isLate ? 'late' : 'present']
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'attendance.clock_in',
          entityType: 'attendance',
          entityId: inserted.id,
          details: { date: today, isLate, lateMinutes }
        });
        return {
          status: 201,
          body: {
            success: true,
            message: isLate
              ? `Clocked in at ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(now)} — marked late by ${lateMinutes} minutes.`
              : 'Clocked in. Have a great shift.',
            attendance: serializeAttendance(inserted, today, now)
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/attendance/clock-out',
      handler: async (ctx) => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const existing = await one(
          `SELECT * FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date = $2::date`,
          [ctx.auth.employee.id, today]
        );
        if (!existing) fail(409, 'NOT_CLOCKED_IN', 'You have not clocked in today.');
        if (existing.clock_out_at) fail(409, 'ALREADY_CLOCKED_OUT', 'You have already clocked out today.');
        const updated = await one(
          `UPDATE ${tbl('attendance')} SET clock_out_at = $1::timestamptz, updated_at = $1::timestamptz WHERE id = $2::uuid RETURNING *`,
          [now.toISOString(), existing.id]
        );
        const minutes = sec.minutesBetween(updated.clock_in_at, updated.clock_out_at);
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'attendance.clock_out',
          entityType: 'attendance',
          entityId: updated.id,
          details: { date: today, workedMinutes: minutes }
        });
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        return {
          body: {
            success: true,
            message: `Clocked out. Total time today: ${hours}h ${String(mins).padStart(2, '0')}m.`,
            attendance: serializeAttendance(updated, today, now)
          }
        };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/attendance/today',
      handler: async (ctx) => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const row = await one(
          `SELECT * FROM ${tbl('attendance')} WHERE employee_pk = $1::uuid AND work_date = $2::date`,
          [ctx.auth.employee.id, today]
        );
        return {
          body: {
            success: true,
            date: today,
            serverTime: now.toISOString(),
            shiftStart: config.shiftStart,
            lateGraceMinutes: config.lateGraceMinutes,
            attendance: serializeAttendance(row, today, now)
          }
        };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/attendance/summary',
      handler: async (ctx) => {
        const month = ctx.query.get('month') ? sec.monthString(ctx.query.get('month')) : sec.istDateStr().slice(0, 7);
        const summary = await monthlySummary(ctx.auth.employee.id, month);
        return {
          body: {
            success: true,
            shiftStart: config.shiftStart,
            lateGraceMinutes: config.lateGraceMinutes,
            ...summary
          }
        };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/attendance/team',
      permission: 'attendance.view_all',
      handler: async (ctx) => {
        const now = new Date();
        const today = sec.istDateStr(now);
        const date = ctx.query.get('date') ? sec.isoDate(ctx.query.get('date'), 'Date') : today;
        const employees = await q(`SELECT * FROM ${tbl('employees')} WHERE is_active = TRUE ORDER BY name ASC`, []);
        const rows = await q(`SELECT * FROM ${tbl('attendance')} WHERE work_date = $1::date`, [date]);
        const leaves = await q(
          `SELECT employee_pk FROM ${tbl('leave_requests')} WHERE status = 'approved' AND start_date <= $1::date AND end_date >= $1::date`,
          [date]
        );
        const byEmployee = new Map(rows.map((r) => [r.employee_pk, r]));
        const onLeave = new Set(leaves.map((l) => l.employee_pk));
        const list = employees.map((e) => {
          const record = serializeAttendance(byEmployee.get(e.id), sec.istDateStr(), now);
          let status;
          if (record) status = record.status;
          else if (onLeave.has(e.id)) status = 'leave';
          else status = 'absent';
          return {
            employee: {
              id: e.id,
              employeeId: e.employee_id,
              name: e.name,
              role: e.role,
              roleLabel: ROLE_LABELS[e.role] || e.role
            },
            status,
            onLeave: onLeave.has(e.id),
            attendance: record
          };
        });
        const summary = {
          totalEmployees: list.length,
          present: list.filter((x) => x.attendance).length,
          late: list.filter((x) => x.attendance && x.attendance.isLate).length,
          working: list.filter((x) => x.attendance && x.attendance.isWorking).length,
          onLeave: list.filter((x) => x.status === 'leave').length,
          absent: list.filter((x) => x.status === 'absent').length
        };
        return { body: { success: true, date, today, shiftStart: config.shiftStart, employees: list, summary } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/attendance/records',
      permission: 'attendance.view_all',
      handler: async (ctx) => {
        const employeePk = sec.uuid(ctx.query.get('employeeId'), 'Employee');
        const month = ctx.query.get('month') ? sec.monthString(ctx.query.get('month')) : sec.istDateStr().slice(0, 7);
        const employee = await one(`SELECT * FROM ${tbl('employees')} WHERE id = $1::uuid`, [employeePk]);
        if (!employee) fail(404, 'NOT_FOUND', 'Employee not found.');
        const summary = await monthlySummary(employeePk, month);
        return {
          body: {
            success: true,
            employee: serializeEmployee(employee),
            shiftStart: config.shiftStart,
            lateGraceMinutes: config.lateGraceMinutes,
            ...summary
          }
        };
      }
    },

    /* --------------------------------- leave -------------------------------- */
    {
      method: 'GET',
      path: '/api/employee/leave/mine',
      handler: async (ctx) => {
        const rows = await q(
          `SELECT l.*, e.name AS reviewer_name
           FROM ${tbl('leave_requests')} l LEFT JOIN ${tbl('employees')} e ON e.id = l.reviewed_by
           WHERE l.employee_pk = $1::uuid ORDER BY l.created_at DESC LIMIT 100`,
          [ctx.auth.employee.id]
        );
        return { body: { success: true, requests: rows.map((r) => serializeLeave(r)) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/leave',
      handler: async (ctx) => {
        const leaveType = sec.oneOf(ctx.body.leaveType, 'Leave type', LEAVE_TYPES);
        const startDate = sec.isoDate(ctx.body.startDate, 'Start date');
        const endDate = sec.isoDate(ctx.body.endDate, 'End date');
        const reason = sec.str(ctx.body.reason, 'Reason', { min: 3, max: 300 });
        const today = sec.istDateStr();
        if (endDate < startDate) fail(400, 'VALIDATION_ERROR', 'End date must be on or after the start date.');
        if (startDate < today) fail(400, 'VALIDATION_ERROR', 'Leave can only be requested from today onwards.');
        const days = sec.daysInclusive(startDate, endDate);
        if (days > 31) fail(400, 'VALIDATION_ERROR', 'A single leave request cannot exceed 31 days.');

        const overlap = await one(
          `SELECT id FROM ${tbl('leave_requests')}
           WHERE employee_pk = $1::uuid AND status IN ('pending','approved') AND start_date <= $2::date AND end_date >= $3::date
           LIMIT 1`,
          [ctx.auth.employee.id, endDate, startDate]
        );
        if (overlap) fail(409, 'LEAVE_OVERLAP', 'You already have a pending or approved leave request covering these dates.');

        const inserted = await one(
          `INSERT INTO ${tbl('leave_requests')} (id, employee_pk, leave_type, start_date, end_date, days, reason, status, created_at)
           VALUES ($1, $2::uuid, $3, $4::date, $5::date, $6, $7, 'pending', $8::timestamptz) RETURNING *`,
          [crypto.randomUUID(), ctx.auth.employee.id, leaveType, startDate, endDate, days, reason, new Date().toISOString()]
        );
        const approvers = await store.approverIds('leave.approve', ctx.auth.employee.id);
        await store.notifyMany(approvers, {
          type: 'leave',
          title: 'New leave request',
          body: `${ctx.auth.employee.name} requested ${days} day${days === 1 ? '' : 's'} of ${leaveType} leave (${startDate} → ${endDate}).`,
          data: { screen: 'LeaveApprovals', leaveId: inserted.id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'leave.requested',
          entityType: 'leave',
          entityId: inserted.id,
          details: { leaveType, startDate, endDate, days }
        });
        return { status: 201, body: { success: true, request: serializeLeave(inserted) } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/leave/:id/cancel',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Leave request');
        const row = await one(`SELECT * FROM ${tbl('leave_requests')} WHERE id = $1::uuid`, [id]);
        if (!row || row.employee_pk !== ctx.auth.employee.id) fail(404, 'NOT_FOUND', 'Leave request not found.');
        if (row.status !== 'pending') fail(409, 'NOT_CANCELLABLE', 'Only pending leave requests can be cancelled.');
        const updated = await one(
          `UPDATE ${tbl('leave_requests')} SET status = 'cancelled', reviewed_at = $1::timestamptz, review_note = 'Cancelled by employee'
           WHERE id = $2::uuid RETURNING *`,
          [new Date().toISOString(), id]
        );
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'leave.cancelled',
          entityType: 'leave',
          entityId: id
        });
        return { body: { success: true, request: serializeLeave(updated) } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/leave/team',
      permission: 'leave.approve',
      handler: async (ctx) => {
        const statusFilter = ctx.query.get('status') || 'all';
        const rows = await q(
          `SELECT l.*, e.employee_id, e.name AS employee_name, e.role AS employee_role, r.name AS reviewer_name
           FROM ${tbl('leave_requests')} l
           JOIN ${tbl('employees')} e ON e.id = l.employee_pk
           LEFT JOIN ${tbl('employees')} r ON r.id = l.reviewed_by
           ORDER BY CASE l.status WHEN 'pending' THEN 0 ELSE 1 END, l.created_at DESC LIMIT 300`,
          []
        );
        const counts = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
        rows.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
        const filtered = ['pending', 'approved', 'rejected', 'cancelled'].includes(statusFilter)
          ? rows.filter((r) => r.status === statusFilter)
          : rows;
        return {
          body: {
            success: true,
            summary: { ...counts, total: rows.length },
            requests: filtered.map((r) => serializeLeave(r, { employee: true }))
          }
        };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/leave/:id/decision',
      permission: 'leave.approve',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Leave request');
        const decision = sec.oneOf(ctx.body.decision, 'Decision', ['approved', 'rejected']);
        const note = sec.str(ctx.body.note, 'Note', { optional: true, max: 300 });
        const row = await one(`SELECT * FROM ${tbl('leave_requests')} WHERE id = $1::uuid`, [id]);
        if (!row) fail(404, 'NOT_FOUND', 'Leave request not found.');
        if (row.status !== 'pending') fail(409, 'ALREADY_REVIEWED', 'This leave request has already been processed.');
        if (row.employee_pk === ctx.auth.employee.id) {
          fail(403, 'SELF_APPROVAL', 'You cannot review your own leave request. Ask another manager or owner.');
        }
        const updated = await one(
          `UPDATE ${tbl('leave_requests')} SET status = $1, reviewed_by = $2::uuid, reviewed_at = $3::timestamptz, review_note = $4
           WHERE id = $5::uuid RETURNING *`,
          [decision, ctx.auth.employee.id, new Date().toISOString(), note, id]
        );
        await store.notify(row.employee_pk, {
          type: 'leave',
          title: `Leave request ${decision}`,
          body: `Your ${row.leave_type} leave from ${sec.dateOnly(row.start_date)} to ${sec.dateOnly(row.end_date)} was ${decision} by ${ctx.auth.employee.name}.${note ? ` Note: ${note}` : ''}`,
          data: { screen: 'Attendance', leaveId: id }
        });
        await store.logActivity({
          employee: ctx.auth.employee,
          action: `leave.${decision}`,
          entityType: 'leave',
          entityId: id,
          details: { employeePk: row.employee_pk, startDate: sec.dateOnly(row.start_date), endDate: sec.dateOnly(row.end_date), days: Number(row.days) }
        });
        return {
          body: {
            success: true,
            request: serializeLeave({ ...updated, reviewer_name: ctx.auth.employee.name })
          }
        };
      }
    }
  ];
};

module.exports.serializeAttendance = serializeAttendance;
