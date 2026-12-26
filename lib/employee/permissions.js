'use strict';

/**
 * Role-based access control for the ÉCHO Employee app.
 *
 * A permission is only ever checked on the server. The mobile app receives the
 * resolved list so it can hide features, never to enforce them.
 */

const ROLES = ['owner', 'manager', 'sales', 'inventory'];

const ROLE_LABELS = {
  owner: 'Owner / Super Admin',
  manager: 'Manager',
  sales: 'Sales Employee',
  inventory: 'Inventory Employee'
};

const BASE_PERMISSIONS = ['attendance.self', 'leave.self', 'tasks.self'];

const ALL_PERMISSIONS = [
  ...BASE_PERMISSIONS,
  'employees.manage',
  'employees.view',
  'attendance.view_all',
  'leave.approve',
  'tasks.assign',
  'tasks.view_all',
  'tasks.cancel',
  'inventory.view',
  'inventory.update',
  'inventory.manage',
  'inventory.approve',
  'orders.view',
  'orders.create',
  'orders.update',
  'orders.pii',
  'stats.view',
  'announcements.publish',
  'activity.view',
  'app.download'
];

const ROLE_PERMISSIONS = {
  owner: ALL_PERMISSIONS,
  manager: [
    ...BASE_PERMISSIONS,
    'employees.view',
    'attendance.view_all',
    'leave.approve',
    'tasks.assign',
    'tasks.view_all',
    'tasks.cancel',
    'inventory.view',
    'inventory.update',
    'inventory.manage',
    'inventory.approve',
    'orders.view',
    'orders.create',
    'orders.update',
    'orders.pii',
    'stats.view',
    'activity.view',
    'app.download'
  ],
  sales: [...BASE_PERMISSIONS, 'orders.view', 'orders.create', 'orders.update'],
  inventory: [...BASE_PERMISSIONS, 'inventory.view', 'inventory.update']
};

function isRole(role) {
  return ROLES.includes(role);
}

function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ? [...ROLE_PERMISSIONS[role]] : [];
}

function hasPermission(role, permission) {
  if (role === 'owner') return true;
  return permissionsFor(role).includes(permission);
}

module.exports = {
  ROLES,
  ROLE_LABELS,
  ALL_PERMISSIONS,
  BASE_PERMISSIONS,
  ROLE_PERMISSIONS,
  isRole,
  permissionsFor,
  hasPermission
};
