'use strict';

/**
 * Role-based access control for the admin panel.
 * Each preset role gets read / write (create) / edit (update, change status) per module.
 * Roles are fixed presets for now (custom role builder can be added later).
 */
const MODULES = {
  dashboard: 'Dashboard overview',
  tags: 'QR tags (list, generate, status, assign)',
  orders: 'Online orders',
  partners: 'Affiliate partners & applications',
  sales: 'Sales',
  wallet: 'Wallet & withdrawals',
  enquiries: 'Website enquiries',
  staff: 'Departments & employees',
};
const ACTIONS = ['read', 'write', 'edit'];

const all = { read: true, write: true, edit: true };
const R = { read: true };
const RE = { read: true, edit: true };

const ROLES = {
  'Super Admin': {
    label: 'Super Admin',
    description: 'Full control of everything, including departments, employees and roles.',
    permissions: Object.fromEntries(Object.keys(MODULES).map((m) => [m, all])),
  },
  Admin: {
    label: 'Admin',
    description: 'Runs day-to-day operations. Everything except managing employees (view only).',
    permissions: { dashboard: R, tags: all, orders: all, partners: all, sales: all, wallet: all, enquiries: all, staff: R },
  },
  'Operations Manager': {
    label: 'Operations Manager',
    description: 'Generates and manages tags, fulfils online orders. Can view partners and sales.',
    permissions: { dashboard: R, tags: all, orders: all, partners: R, sales: R, enquiries: R },
  },
  'Sales Manager': {
    label: 'Sales Manager',
    description: 'Manages affiliate partners, applications and sales. Can view tags, orders and wallet.',
    permissions: { dashboard: R, partners: all, sales: all, tags: R, orders: R, wallet: R, enquiries: R },
  },
  Accountant: {
    label: 'Accountant',
    description: 'Handles wallet, commissions and withdrawals. Read-only for orders, sales and partners.',
    permissions: { dashboard: R, wallet: all, sales: R, orders: R, partners: R },
  },
  'Support Admin': {
    label: 'Support Executive',
    description: 'Answers customers: replies to enquiries, tracks orders and tags. Cannot generate tags or touch money.',
    permissions: { dashboard: R, enquiries: all, orders: RE, tags: RE, partners: R },
  },
};

const STAFF_ROLES = Object.keys(ROLES);

const hasPermission = (role, permission) => {
  const [mod, act] = String(permission).split(':');
  const r = ROLES[role];
  return Boolean(r && r.permissions[mod] && r.permissions[mod][act]);
};

const permissionsFor = (role) => {
  const r = ROLES[role];
  if (!r) return {};
  return Object.fromEntries(Object.keys(MODULES).map((m) => [m, ACTIONS.filter((a) => r.permissions[m] && r.permissions[m][a])]));
};

module.exports = { MODULES, ACTIONS, ROLES, STAFF_ROLES, hasPermission, permissionsFor };
