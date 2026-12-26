'use strict';

const crypto = require('crypto');
const sec = require('../security');
const { hasPermission } = require('../permissions');

const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const TASK_STATUSES = ['pending', 'in_progress', 'completed', 'cancelled'];
const ASSIGNEE_STATUSES = ['pending', 'in_progress', 'completed'];

const TASK_SELECT = (tbl) => `
  SELECT t.*, a.name AS assignee_name, a.employee_id AS assignee_employee_id, a.role AS assignee_role,
         b.name AS assigner_name, b.employee_id AS assigner_employee_id
  FROM ${tbl('tasks')} t
  JOIN ${tbl('employees')} a ON a.id = t.assigned_to
  JOIN ${tbl('employees')} b ON b.id = t.assigned_by
`;

function serializeTask(row) {
  const today = sec.istDateStr();
  const dueDate = row.due_date ? sec.dateOnly(row.due_date) : null;
  const open = ['pending', 'in_progress'].includes(row.status);
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    priority: row.priority,
    dueDate,
    status: row.status,
    overdue: Boolean(open && dueDate && dueDate < today),
    completedAt: sec.toIso(row.completed_at),
    createdAt: sec.toIso(row.created_at),
    updatedAt: sec.toIso(row.updated_at),
    assignedTo: {
      id: row.assigned_to,
      name: row.assignee_name,
      employeeId: row.assignee_employee_id,
      role: row.assignee_role
    },
    assignedBy: {
      id: row.assigned_by,
      name: row.assigner_name,
      employeeId: row.assigner_employee_id
    }
  };
}

module.exports = function taskRoutes(app) {
  const { store, config } = app;
  const { q, one, tbl } = store;
  const fail = app.fail;

  const TASK_SQL = TASK_SELECT(tbl);

  async function loadTask(id) {
    return one(`${TASK_SQL} WHERE t.id = $1::uuid`, [id]);
  }

  return [
    {
      method: 'GET',
      path: '/api/employee/tasks',
      handler: async (ctx) => {
        const canViewAll = hasPermission(ctx.auth.employee.role, 'tasks.view_all');
        const scope = ctx.query.get('scope') || 'mine';
        if (scope === 'all' && !canViewAll) fail(403, 'FORBIDDEN', 'You do not have permission to view all tasks.');
        const statusFilter = ctx.query.get('status') || 'all';
        const priorityFilter = ctx.query.get('priority') || 'all';
        if (priorityFilter !== 'all' && !PRIORITIES.includes(priorityFilter)) {
          fail(400, 'VALIDATION_ERROR', 'Unknown priority filter.');
        }
        if (!['all', 'open', ...TASK_STATUSES].includes(statusFilter)) {
          fail(400, 'VALIDATION_ERROR', 'Unknown status filter.');
        }
        const rows =
          scope === 'all'
            ? await q(
                `${TASK_SQL} ORDER BY CASE t.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END,
                   CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                   t.due_date ASC NULLS LAST, t.created_at DESC LIMIT 300`,
                []
              )
            : await q(
                `${TASK_SQL} WHERE t.assigned_to = $1::uuid ORDER BY CASE t.status WHEN 'completed' THEN 1 WHEN 'cancelled' THEN 2 ELSE 0 END,
                   CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                   t.due_date ASC NULLS LAST, t.created_at DESC LIMIT 300`,
                [ctx.auth.employee.id]
              );
        const all = rows.map(serializeTask);
        const summary = {
          total: all.length,
          pending: all.filter((t) => t.status === 'pending').length,
          inProgress: all.filter((t) => t.status === 'in_progress').length,
          completed: all.filter((t) => t.status === 'completed').length,
          cancelled: all.filter((t) => t.status === 'cancelled').length,
          overdue: all.filter((t) => t.overdue).length
        };
        let list = all;
        if (statusFilter === 'open') list = list.filter((t) => ['pending', 'in_progress'].includes(t.status));
        else if (statusFilter !== 'all') list = list.filter((t) => t.status === statusFilter);
        if (priorityFilter !== 'all') list = list.filter((t) => t.priority === priorityFilter);
        return { body: { success: true, scope, tasks: list, summary } };
      }
    },
    {
      method: 'POST',
      path: '/api/employee/tasks',
      permission: 'tasks.assign',
      handler: async (ctx) => {
        const title = sec.str(ctx.body.title, 'Task title', { min: 2, max: 120 });
        const description = sec.str(ctx.body.description, 'Description', { optional: true, allowEmpty: true, max: 2000 }) || '';
        const priority = sec.oneOf(ctx.body.priority || 'medium', 'Priority', PRIORITIES);
        const dueDate = sec.isoDate(ctx.body.dueDate, 'Due date', { optional: true });
        if (dueDate && dueDate < sec.istDateStr()) fail(400, 'VALIDATION_ERROR', 'Due date cannot be in the past.');
        const assignedTo = sec.uuid(ctx.body.assignedTo, 'Assignee');
        const employee = await one(`SELECT * FROM ${tbl('employees')} WHERE id = $1::uuid`, [assignedTo]);
        if (!employee || !employee.is_active) fail(400, 'VALIDATION_ERROR', 'Choose an active employee to assign this task to.');

        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await q(
          `INSERT INTO ${tbl('tasks')} (id, title, description, priority, due_date, assigned_to, assigned_by, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::date, $6::uuid, $7::uuid, 'pending', $8::timestamptz, $8::timestamptz)`,
          [id, title, description, priority, dueDate, assignedTo, ctx.auth.employee.id, now]
        );
        if (assignedTo !== ctx.auth.employee.id) {
          await store.notify(assignedTo, {
            type: 'task',
            title: `New task: ${title}`,
            body: `Assigned by ${ctx.auth.employee.name} · Priority: ${priority}${dueDate ? ` · Due ${dueDate}` : ''}`,
            data: { screen: 'TaskDetail', taskId: id }
          });
        }
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'task.assigned',
          entityType: 'task',
          entityId: id,
          details: { title, priority, dueDate, assignedTo: employee.employee_id }
        });
        const row = await loadTask(id);
        return { status: 201, body: { success: true, task: serializeTask(row) } };
      }
    },
    {
      method: 'GET',
      path: '/api/employee/tasks/:id',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Task');
        const row = await loadTask(id);
        if (!row) fail(404, 'NOT_FOUND', 'Task not found.');
        if (row.assigned_to !== ctx.auth.employee.id && !hasPermission(ctx.auth.employee.role, 'tasks.view_all')) {
          fail(404, 'NOT_FOUND', 'Task not found.');
        }
        return { body: { success: true, task: serializeTask(row) } };
      }
    },
    {
      method: 'PATCH',
      path: '/api/employee/tasks/:id/status',
      handler: async (ctx) => {
        const id = sec.uuid(ctx.params.id, 'Task');
        const nextStatus = sec.oneOf(ctx.body.status, 'Status', TASK_STATUSES);
        const row = await one(`SELECT * FROM ${tbl('tasks')} WHERE id = $1::uuid`, [id]);
        if (!row) fail(404, 'NOT_FOUND', 'Task not found.');
        const isAssignee = row.assigned_to === ctx.auth.employee.id;
        const canManage = hasPermission(ctx.auth.employee.role, 'tasks.cancel') || hasPermission(ctx.auth.employee.role, 'tasks.view_all');
        if (!isAssignee && !canManage) fail(404, 'NOT_FOUND', 'Task not found.');
        if (row.status === 'cancelled') fail(409, 'TASK_CANCELLED', 'This task was cancelled and can no longer be updated.');
        if (nextStatus === 'cancelled') {
          if (!hasPermission(ctx.auth.employee.role, 'tasks.cancel')) {
            fail(403, 'FORBIDDEN', 'Only managers and owners can cancel tasks.');
          }
          if (row.status === 'completed') fail(409, 'INVALID_TRANSITION', 'Completed tasks cannot be cancelled.');
        } else if (!isAssignee && !canManage) {
          fail(403, 'FORBIDDEN', 'You do not have permission to update this task.');
        }

        if (nextStatus === row.status) {
          return { body: { success: true, task: serializeTask(await loadTask(id)), changed: false } };
        }
        const now = new Date().toISOString();
        let completedAt = row.completed_at;
        if (nextStatus === 'completed') completedAt = now;
        else if (row.status === 'completed') completedAt = null;

        await q(
          `UPDATE ${tbl('tasks')} SET status = $1, completed_at = $2::timestamptz, updated_at = $3::timestamptz WHERE id = $4::uuid`,
          [nextStatus, completedAt, now, id]
        );

        if (nextStatus === 'completed' && row.assigned_by !== ctx.auth.employee.id) {
          await store.notify(row.assigned_by, {
            type: 'task',
            title: `Task completed: ${row.title}`,
            body: `${ctx.auth.employee.name} marked the task as completed.`,
            data: { screen: 'TaskDetail', taskId: id }
          });
        }
        if (nextStatus === 'cancelled' && row.assigned_to !== ctx.auth.employee.id) {
          await store.notify(row.assigned_to, {
            type: 'task',
            title: `Task cancelled: ${row.title}`,
            body: `${ctx.auth.employee.name} cancelled this task.`,
            data: { screen: 'TaskDetail', taskId: id }
          });
        }
        await store.logActivity({
          employee: ctx.auth.employee,
          action: 'task.status_updated',
          entityType: 'task',
          entityId: id,
          details: { title: row.title, from: row.status, to: nextStatus }
        });
        return { body: { success: true, task: serializeTask(await loadTask(id)) } };
      }
    }
  ];
};

module.exports.PRIORITIES = PRIORITIES;
module.exports.TASK_STATUSES = TASK_STATUSES;
module.exports.ASSIGNEE_STATUSES = ASSIGNEE_STATUSES;
