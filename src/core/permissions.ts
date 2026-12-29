// The catalogue of things that can be permitted. Who holds them is configured in the app.

export const PERMISSION_GROUPS: { module: string; items: [string, string][] }[] = [
  { module: 'Dashboard', items: [['dashboard.view', 'View financial dashboard']] },
  { module: 'Billing', items: [
    ['transactions.create', 'Create transactions'],
    ['transactions.served_by', 'Choose who served a sale (otherwise it is the person billing)'],
    ['discounts.apply', 'Apply eligible customer discounts'],
    ['discounts.override', 'Give manual discounts'],
  ] },
  { module: 'Transactions', items: [
    ['transactions.view', 'View transactions'],
    ['transactions.export', 'Export transactions'],
    ['receipts.print', 'Print receipts and send them on WhatsApp'],
    ['transactions.refund', 'Approve refunds and cancellations'],
  ] },
  { module: 'Customers', items: [
    ['customers.view', 'View and search customers'],
    ['customers.create', 'Register customers'],
    ['customers.update', 'Edit customers'],
  ] },
  { module: 'Services and deals', items: [
    ['catalog.view', 'View services and deals'],
    ['catalog.create', 'Create services and deals'],
    ['catalog.update', 'Edit services and deals'],
    ['catalog.delete', 'Delete services and deals'],
    ['discounts.manage', 'Manage customer discount rules'],
    ['loyalty.manage', 'Set up the loyalty stamp card'],
    ['loyalty.adjust', 'Add or remove a customer\'s stamps by hand'],
  ] },
  { module: 'Staff', items: [
    ['staff.view', 'View staff'],
    ['staff.create', 'Create staff'],
    ['staff.update', 'Edit staff and portal access'],
    ['roles.manage', 'Manage roles and permissions'],
  ] },
  { module: 'Attendance', items: [
    ['attendance.view_own', 'View own attendance'],
    ['attendance.self', 'Check in and out manually (self)'],
    ['attendance.view', 'View all attendance'],
    ['attendance.manage', 'Record and correct attendance'],
    ['notifications.attendance', 'Receive attendance alerts'],
    ['devices.manage', 'Manage biometric devices'],
  ] },
  { module: 'Reports', items: [
    ['reports.view', 'View reports'],
    ['reports.export', 'Export reports'],
  ] },
  { module: 'Cash drawer', items: [
    ['cash.close', 'Count and close the cash drawer'],
    ['cash.view', 'See expected cash, closings and shortages'],
    ['cash.void', 'Void the latest cash closing so it can be counted again'],
  ] },
  { module: 'Expenses and inventory', items: [
    ['expenses.view', 'View expenses'],
    ['expenses.manage', 'Record expenses'],
    ['inventory.view', 'View inventory'],
    ['inventory.manage', 'Manage inventory'],
  ] },
  { module: 'System', items: [
    ['settings.manage', 'Change system settings'],
    ['branches.manage', 'Add and edit branches'],
    ['branches.all', 'Work in and see every branch'],
    ['audit.view', 'View audit logs'],
  ] },
];

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((g) => g.items.map(([key]) => key));

export const DEFAULT_ROLES = [
  {
    name: 'Reception',
    description: 'Billing counter: customers, transactions and receipts',
    permissions: [
      'customers.view', 'customers.create', 'catalog.view', 'transactions.create', 'transactions.served_by', 'transactions.view',
      'discounts.apply', 'receipts.print', 'attendance.view_own', 'notifications.attendance', 'cash.close',
    ],
  },
  {
    name: 'Barber',
    description: 'Own attendance and service list',
    permissions: ['customers.view', 'catalog.view', 'attendance.view_own'],
  },
  {
    name: 'Manager',
    description: 'Daily operations including reports and refunds',
    permissions: ALL_PERMISSIONS.filter((p) => !['roles.manage', 'settings.manage', 'audit.view', 'branches.manage'].includes(p)),
  },
];

export function effectivePermissions(
  rolePermissions: string[], grants: string[], denies: string[],
): string[] {
  const set = new Set([...rolePermissions, ...grants]);
  denies.forEach((d) => set.delete(d));
  return ALL_PERMISSIONS.filter((p) => set.has(p));
}

export function can(user: { isSuperAdmin: boolean; permissions: string[] } | null, permission: string) {
  return !!user && (user.isSuperAdmin || user.permissions.includes(permission));
}
