// Demo mode: the same API as the NestJS backend, served from browser storage.
// It exists so the frontend can be tried before the backend is connected. It is not secure.
import { dashboard, toSales, type Filters, type Granularity } from '../core/analytics';
import { decideScan, shiftFor, summarizeDays, summarizeStaff } from '../core/attendance';
import { ALL_PERMISSIONS, can, effectivePermissions } from '../core/permissions';
import { buildQuote, dealOriginal, dealPrice, isDealAvailable, RuleError } from '../core/pricing';
import { buildReport, reportPermission } from '../core/reports';
import type { ManualDiscount, SessionUser, Staff, StaffDay, Transaction } from '../core/types';
import { addDays, dayKey, isDate, localToUtc, normalizeCnic, normalizePhone, passwordProblem } from '../core/util';
import { createSeed, DEMO_VERSION, type DemoDb } from './seed';

export class DemoError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (status: number, message: string): never => { throw new DemoError(status, message); };

const KEY = 'salon-demo-db';
let memory: DemoDb | null = null;

function load(): DemoDb {
  if (memory) return memory;
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as DemoDb | null;
    if (stored?.version === DEMO_VERSION) return (memory = stored);
  } catch { /* unreadable storage: start again */ }
  return (memory = createSeed());
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* storage full or blocked */ }
}
export function resetDemo() {
  memory = createSeed();
  save();
}

type Ctx = { db: DemoDb; user: SessionUser; body: any; query: Record<string, string>; params: string[] };
type Handler = (c: Ctx) => unknown;
const routes: { method: string; pattern: RegExp; dynamic: boolean; permission: string[]; handler: Handler }[] = [];
function route(method: string, path: string, permission: string | string[], handler: Handler) {
  routes.push({
    method, handler, dynamic: path.includes(':'), permission: ([] as string[]).concat(permission).filter(Boolean),
    pattern: new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$'),
  });
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const nowIso = () => new Date().toISOString();
const need = (value: unknown, label: string) => {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, 500) : fail(400, `${label} is required.`);
};
const whole = (value: unknown, label: string, min = 0) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= 2_000_000_000 ? n : fail(400, `${label} is not a valid amount.`);
};
const find = <T extends { id: string }>(list: T[], id: string, label: string): T =>
  list.find((x) => x.id === id) ?? fail(404, `${label} not found.`);

function audit(c: Ctx | { db: DemoDb; user: SessionUser }, module: string, action: string, recordId: string, before: unknown = null, after: unknown = null) {
  c.db.audit.unshift({ id: uid(), createdAt: nowIso(), userName: c.user.name, module, action, recordId, before, after, ip: 'demo' });
  c.db.audit.length = Math.min(c.db.audit.length, 400);
}
function notify(db: DemoDb, type: string, title: string, body: string, permission: string | null) {
  db.notifications.unshift({ id: uid(), type, title, body, permission, createdAt: nowIso(), readBy: [] });
  db.notifications.length = Math.min(db.notifications.length, 100);
}

function sessionUser(db: DemoDb, userId: string | null): SessionUser | null {
  const u = db.users.find((x) => x.id === userId);
  if (!u) return null;
  const s = db.staff.find((x) => x.id === u.staffId);
  if (!u.isSuperAdmin && (!s || !s.portalEnabled || s.status !== 'active')) return null;
  const rolePerms = db.roles.filter((r) => s?.roleIds.includes(r.id)).flatMap((r) => r.permissions);
  return {
    id: u.id, name: u.name, email: u.email, isSuperAdmin: u.isSuperAdmin, staffId: u.staffId,
    permissions: u.isSuperAdmin ? ALL_PERMISSIONS : effectivePermissions(rolePerms, s!.grants, s!.denies),
  };
}

const paginate = <T>(items: T[], q: Record<string, string>) => {
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(q.pageSize) || 20));
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
};

function filtersFrom(db: DemoDb, q: Record<string, string>): Filters & { staffId?: string; customerId?: string } {
  const today = dayKey(new Date(), db.settings.timezone);
  return {
    from: isDate(q.from) ? q.from : addDays(today, -29), to: isDate(q.to) ? q.to : today,
    staffUserId: q.staffUserId || undefined, servedById: q.servedById || undefined, serviceId: q.serviceId || undefined, dealId: q.dealId || undefined,
    method: q.method || undefined, status: q.status || undefined, staffId: q.staffId || undefined,
    customerId: q.customerId || undefined,
  };
}

// ---- Settings ----
route('GET', 'settings', '', (c) => c.db.settings);
route('PATCH', 'settings', 'settings.manage', (c) => {
  const before = c.db.settings;
  const next = { ...before, ...c.body };
  if (![2, 3].includes(next.precision)) fail(400, 'Precision must be 2 or 3.');
  if (!next.paymentMethods.some((m: any) => m.active)) fail(400, 'Keep at least one payment method active.');
  c.db.settings = next;
  audit(c, 'settings', 'update', 'settings', before, next);
  return next;
});

// ---- Customers ----
const history = (db: DemoDb, customerId: string) =>
  db.transactions.filter((t) => t.customerId === customerId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

route('GET', 'customers', 'customers.view', (c) => {
  const s = (c.query.search ?? '').toLowerCase();
  const list = c.db.customers
    .filter((x) => !s || x.name.toLowerCase().includes(s) || x.phone.includes(s.replace(/\s/g, '')))
    .sort((a, b) => (b.lastVisitAt ?? b.createdAt).localeCompare(a.lastVisitAt ?? a.createdAt));
  return paginate(list, c.query);
});
route('GET', 'customers/lookup', ['customers.view', 'transactions.create'], (c) => {
  const phone = normalizePhone(c.query.phone, c.db.settings.countryCode) ?? fail(400, 'Enter a valid contact number.');
  const customer = c.db.customers.find((x) => x.phone === phone) ?? null;
  return { phone, customer, transactions: customer ? history(c.db, customer.id).slice(0, 10) : [] };
});
route('POST', 'customers', 'customers.create', (c) => {
  const name = need(c.body.name, 'Name');
  const phone = normalizePhone(c.body.phone, c.db.settings.countryCode) ?? fail(400, 'Enter a valid contact number.');
  if (c.db.customers.some((x) => x.phone === phone)) fail(409, 'A customer with this number is already registered.');
  const customer = { id: uid(), name, phone, status: 'active' as const, totalVisits: 0, totalSpent: 0, lastVisitAt: null, createdAt: nowIso(), notes: String(c.body.notes ?? '') };
  c.db.customers.push(customer);
  audit(c, 'customers', 'create', customer.id, null, { name, phone });
  notify(c.db, 'customer', 'New customer registered', `${name} (${phone})`, 'customers.view');
  return customer;
});
route('GET', 'customers/:id', 'customers.view', (c) => ({
  customer: find(c.db.customers, c.params[0], 'Customer'), transactions: history(c.db, c.params[0]),
}));
route('PATCH', 'customers/:id', 'customers.update', (c) => {
  const x = find(c.db.customers, c.params[0], 'Customer');
  const before = { ...x };
  if (c.body.name !== undefined) x.name = need(c.body.name, 'Name');
  if (c.body.phone !== undefined) {
    const phone = normalizePhone(c.body.phone, c.db.settings.countryCode) ?? fail(400, 'Enter a valid contact number.');
    if (c.db.customers.some((o) => o.phone === phone && o.id !== x.id)) fail(409, 'Another customer already has this number.');
    x.phone = phone;
  }
  if (c.body.status !== undefined) x.status = c.body.status;
  if (c.body.notes !== undefined) x.notes = String(c.body.notes);
  audit(c, 'customers', 'update', x.id, before, x);
  return x;
});

// ---- Catalogue: services, deals, discount rules ----
function crud(path: string, key: 'services' | 'deals' | 'rules', module: string, perms: { view: string[]; create: string; update: string; delete: string }, clean: (body: any, db: DemoDb) => any) {
  const list = (db: DemoDb) => db[key] as unknown as { id: string; name: string }[];
  route('POST', path, perms.create, (c) => {
    const item = { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), ...clean(c.body, c.db) };
    list(c.db).push(item);
    audit(c, module, 'create', item.id, null, item);
    return item;
  });
  route('PATCH', `${path}/:id`, perms.update, (c) => {
    const item = find(list(c.db), c.params[0], 'Item');
    const before = { ...item };
    Object.assign(item, clean({ ...item, ...c.body }, c.db), { updatedAt: nowIso() });
    audit(c, module, 'update', item.id, before, item);
    return item;
  });
  route('DELETE', `${path}/:id`, perms.delete, (c) => {
    const item = find(list(c.db), c.params[0], 'Item');
    if (key === 'services' && c.db.deals.some((d) => d.items.some((i) => i.serviceId === item.id))) {
      fail(409, 'This service is part of a deal. Remove it from the deal or mark it inactive.');
    }
    (c.db[key] as unknown) = list(c.db).filter((x) => x.id !== item.id);
    audit(c, module, 'delete', item.id, item, null);
    return { ok: true };
  });
}
const catalogView = ['catalog.view', 'transactions.create'];
route('GET', 'services', catalogView, (c) => c.db.services);
crud('services', 'services', 'services', { view: catalogView, create: 'catalog.create', update: 'catalog.update', delete: 'catalog.delete' }, (b) => ({
  name: need(b.name, 'Name'), description: String(b.description ?? ''), price: whole(b.price, 'Price'),
  durationMin: b.durationMin ? whole(b.durationMin, 'Duration', 1) : null, active: b.active !== false,
}));
route('GET', 'deals', catalogView, (c) => {
  const today = dayKey(new Date(), c.db.settings.timezone);
  return c.db.deals.map((d) => ({
    ...d, original: dealOriginal(d, c.db.services), price: dealPrice(d, c.db.services, today, c.db.settings.precision),
    available: isDealAvailable(d, c.db.services, today),
  }));
});
crud('deals', 'deals', 'deals', { view: catalogView, create: 'catalog.create', update: 'catalog.update', delete: 'catalog.delete' }, (b, db) => {
  const items = (b.items ?? []).map((i: any) => ({ serviceId: find(db.services, i.serviceId, 'Service').id, quantity: whole(i.quantity, 'Quantity', 1) }));
  if (!items.length) fail(400, 'Add at least one service to the deal.');
  const value = whole(b.discountValue ?? 0, 'Discount');
  if (b.discountType === 'percent' && value > 10000) fail(400, 'A discount cannot exceed 100%.');
  const optional = (v: any, label: string, min = 0) => (v === null || v === undefined || v === '' ? null : whole(v, label, min));
  return {
    name: need(b.name, 'Name'), description: String(b.description ?? ''), items, discountType: b.discountType ?? 'none', discountValue: value,
    promoPrice: optional(b.promoPrice, 'Promotional price'), promoStart: b.promoStart || null, promoEnd: b.promoEnd || null,
    startDate: b.startDate || null, endDate: b.endDate || null, maxTotalUses: optional(b.maxTotalUses, 'Total uses', 1),
    maxUsesPerCustomer: optional(b.maxUsesPerCustomer, 'Uses per customer', 1), active: b.active !== false,
  };
});
route('GET', 'discount-rules', 'discounts.manage', (c) => c.db.rules.map((r) => ({
  ...r, selectedCustomers: c.db.customers.filter((x) => r.customerIds.includes(x.id)).map(({ id, name, phone }) => ({ id, name, phone })),
})));
crud('discount-rules', 'rules', 'discounts', { view: ['discounts.manage'], create: 'discounts.manage', update: 'discounts.manage', delete: 'discounts.manage' }, (b) => {
  const value = whole(b.value, 'Value', 1);
  if (b.type === 'percent' && value > 10000) fail(400, 'A discount cannot exceed 100%.');
  return {
    name: need(b.name, 'Name'), type: b.type, value, condition: b.condition, threshold: whole(b.threshold || 0, 'Threshold'),
    customerIds: b.customerIds ?? [], minAmount: whole(b.minAmount || 0, 'Minimum amount'),
    maxDiscount: b.maxDiscount ? whole(b.maxDiscount, 'Maximum discount') : null,
    startDate: b.startDate || null, endDate: b.endDate || null, priority: whole(b.priority || 0, 'Priority'), active: b.active !== false,
  };
});

// ---- Billing ----
function quoteFor(c: Ctx) {
  const customer = c.body.customerId ? find(c.db.customers, c.body.customerId, 'Customer') : null;
  if (customer?.status === 'blocked') fail(403, 'This customer is blocked.');
  const manual = (c.body.manualDiscount ?? null) as ManualDiscount;
  if (manual && manual.value > 0) {
    if (!can(c.user, 'discounts.override')) fail(403, 'You do not have permission to give manual discounts.');
    need(manual.reason, 'A reason for the manual discount');
  }
  if (!c.body.items?.length) fail(400, 'Add at least one service or deal.');
  try {
    return {
      customer,
      quote: buildQuote({
        items: c.body.items, services: c.db.services, deals: c.db.deals,
        rules: can(c.user, 'discounts.apply') ? c.db.rules : [], customer, manual, settings: c.db.settings,
        today: dayKey(new Date(), c.db.settings.timezone),
      }),
    };
  } catch (error) {
    if (error instanceof RuleError) fail(400, error.message);
    throw error;
  }
}
route('POST', 'billing/quote', 'transactions.create', (c) => quoteFor(c).quote);
route('POST', 'transactions', 'transactions.create', (c) => {
  const key = need(c.body.idempotencyKey, 'Request key');
  const repeat = c.db.transactions.find((t) => t.idempotencyKey === key);
  if (repeat) return repeat;
  const { customer, quote } = quoteFor(c);
  if (!customer) fail(400, 'Register the customer before completing the transaction.');
  if (c.body.expectedTotal !== quote.total) fail(409, 'Prices changed since the bill was shown. Review the new total.');
  const method = c.db.settings.paymentMethods.find((m) => m.code === c.body.paymentMethod && m.active) ?? fail(400, 'Choose a payment method.');
  const received = c.body.amountReceived === undefined ? quote.total : whole(c.body.amountReceived, 'Amount received');
  if (received < quote.total) fail(400, 'The amount received is less than the total.');
  for (const line of c.body.items.filter((i: any) => i.type === 'deal')) {
    const deal = find(c.db.deals, line.id, 'Deal');
    const used = (only?: string) => c.db.transactions.filter((t) => t.status !== 'cancelled' && (!only || t.customerId === only))
      .flatMap((t) => t.lines).filter((l) => l.type === 'deal' && l.refId === deal.id).reduce((a, l) => a + l.quantity, 0);
    const asked = c.body.items.filter((i: any) => i.type === 'deal' && i.id === deal.id).reduce((a: number, i: any) => a + i.quantity, 0);
    if (deal.maxTotalUses !== null && used() + asked > deal.maxTotalUses) fail(409, `"${deal.name}" has reached its usage limit.`);
    if (deal.maxUsesPerCustomer !== null && used(customer!.id) + asked > deal.maxUsesPerCustomer) fail(409, `This customer has already used "${deal.name}" the allowed number of times.`);
  }
  // Who did the service: the person billing unless someone else is chosen.
  const servedId: string | null = c.body.servedByStaffId === undefined ? c.user.staffId : c.body.servedByStaffId;
  const servedBy = servedId ? find(c.db.staff, servedId, 'The staff member who served') : null;
  if (servedBy && servedBy.status !== 'active') fail(400, `${servedBy.name} is not an active staff member.`);
  const seq = ++c.db.seq;
  const at = nowIso();
  const tx: Transaction & { idempotencyKey: string } = {
    ...quote, id: uid(), idempotencyKey: key, number: `TXN-${dayKey(at, c.db.settings.timezone).replace(/-/g, '')}-${String(seq).padStart(5, '0')}`,
    receiptNo: `R-${String(seq).padStart(6, '0')}`, createdAt: at, customerId: customer!.id, customerName: customer!.name,
    customerPhone: customer!.phone, staffUserId: c.user.id, staffName: c.user.name,
    servedByStaffId: servedBy?.id ?? null, servedByName: servedBy?.name ?? c.user.name, paymentMethod: method.code,
    paymentStatus: 'paid', amountReceived: received, change: received - quote.total, reference: String(c.body.reference ?? ''),
    status: 'completed', refunded: 0, refunds: [], manualReason: quote.manualDiscount ? String(c.body.manualDiscount.reason) : '',
    cancelReason: '', printCount: 0,
  };
  c.db.transactions.push(tx);
  customer!.totalVisits += 1;
  customer!.totalSpent += tx.total;
  customer!.lastVisitAt = at;
  audit(c, 'transactions', 'create', tx.id, null, { number: tx.number, total: tx.total });
  notify(c.db, 'transaction', 'Transaction completed', `${tx.receiptNo} for ${tx.customerName}`, 'transactions.view');
  return tx;
});
route('GET', 'transactions', 'transactions.view', (c) => {
  const f = filtersFrom(c.db, c.query);
  const s = (c.query.search ?? '').toLowerCase();
  // Unlike revenue figures, the listing shows cancelled bills too.
  const statuses = f.status ? [f.status] : ['completed', 'partially_refunded', 'refunded', 'cancelled'];
  const list = statuses.flatMap((status) => toSales(c.db.transactions, { ...f, status }, c.db.settings.timezone).map((x) => x.tx))
    .filter((t) => !s || [t.number, t.receiptNo, t.customerName, t.customerPhone].some((v) => v.toLowerCase().includes(s)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return paginate(list, c.query);
});
route('GET', 'transactions/:id', ['transactions.view', 'transactions.create'], (c) => {
  const tx = find(c.db.transactions, c.params[0], 'Transaction');
  if (!can(c.user, 'transactions.view') && tx.staffUserId !== c.user.id) fail(403, 'You can only open receipts you created.');
  return tx;
});
route('POST', 'transactions/:id/print', 'receipts.print', (c) => {
  const tx = find(c.db.transactions, c.params[0], 'Transaction');
  tx.printCount += 1;
  audit(c, 'receipts', tx.printCount > 1 ? 'reprint' : 'print', tx.id);
  return { printCount: tx.printCount };
});
function refund(c: Ctx, tx: Transaction, amount: number, reason: string) {
  tx.refunds.push({ id: uid(), amount, reason, byName: c.user.name, createdAt: nowIso() });
  tx.refunded += amount;
  const customer = c.db.customers.find((x) => x.id === tx.customerId);
  if (customer) customer.totalSpent = Math.max(0, customer.totalSpent - amount);
}
route('POST', 'transactions/:id/refund', 'transactions.refund', (c) => {
  const tx = find(c.db.transactions, c.params[0], 'Transaction');
  const amount = whole(c.body.amount, 'Refund amount', 1);
  const reason = need(c.body.reason, 'Reason');
  if (tx.status === 'cancelled') fail(409, 'This transaction is cancelled.');
  if (amount > tx.total - tx.refunded) fail(400, 'The refund is larger than the amount still paid.');
  refund(c, tx, amount, reason);
  tx.status = tx.refunded === tx.total ? 'refunded' : 'partially_refunded';
  tx.paymentStatus = tx.status === 'refunded' ? 'refunded' : 'partially_refunded';
  audit(c, 'transactions', 'refund', tx.id, null, { amount, reason });
  return tx;
});
route('POST', 'transactions/:id/cancel', 'transactions.refund', (c) => {
  const tx = find(c.db.transactions, c.params[0], 'Transaction');
  const reason = need(c.body.reason, 'Reason');
  if (tx.status !== 'completed') fail(409, 'Only a completed transaction with no refunds can be cancelled.');
  tx.status = 'cancelled';
  tx.paymentStatus = 'voided';
  tx.cancelReason = reason;
  const customer = c.db.customers.find((x) => x.id === tx.customerId);
  if (customer) {
    customer.totalVisits = Math.max(0, customer.totalVisits - 1);
    customer.totalSpent = Math.max(0, customer.totalSpent - tx.total);
    customer.lastVisitAt = history(c.db, customer.id).find((t) => t.status !== 'cancelled')?.createdAt ?? null;
  }
  audit(c, 'transactions', 'cancel', tx.id, null, { reason });
  return tx;
});

// ---- Staff and roles ----
const staffView = (db: DemoDb, id: string) => db.staff.find((s) => s.id === id)!;
/** Nobody may hand out a permission they do not hold themselves. */
function assertMayGrant(c: Ctx, permissions: string[]) {
  const extra = permissions.filter((p) => !can(c.user, p));
  if (extra.length) fail(403, `You cannot grant permissions you do not have: ${extra.join(', ')}.`);
}
/** Salary and the full CNIC are only for people who may edit staff. */
const shownStaff = (c: Ctx, s: Staff): Staff => (can(c.user, 'staff.update') ? s
  : { ...s, salary: null, cnic: s.cnic ? `${s.cnic.slice(0, 5)}-*******-${s.cnic.slice(-1)}` : '' });
route('GET', 'staff', 'staff.view', (c) => c.db.staff.map((s) => shownStaff(c, s)));
route('GET', 'staff/options', ['dashboard.view', 'reports.view', 'attendance.view', 'attendance.manage', 'transactions.view', 'transactions.create', 'staff.view', 'devices.manage'], (c) => ({
  staff: c.db.staff.filter((s) => s.status === 'active').map((s) => ({ id: s.id, name: s.name })),
  users: c.db.users.map((u) => ({ id: u.id, name: u.name })),
}));
function scheduleFrom(value: unknown): StaffDay[] | null {
  if (value === null || value === undefined) return null;
  const list = Array.isArray(value) ? value : fail(400, 'The working days are not valid.');
  if (!list.length || list.length > 7) fail(400, 'Choose at least one working day.');
  const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
  const days = list.map((d: any) => {
    if (!Number.isInteger(d?.day) || d.day < 0 || d.day > 6 || !hhmm.test(d.start) || !hhmm.test(d.end)) fail(400, 'Each working day needs a start and end time such as 09:30.');
    if (d.start === d.end) fail(400, 'A working day needs different start and end times.');
    return { day: d.day as number, start: d.start as string, end: d.end as string };
  });
  if (new Set(days.map((d) => d.day)).size !== days.length) fail(400, 'Each working day can be listed only once.');
  return days.sort((a, b) => a.day - b.day);
}
function staffFields(c: Ctx, body: any, id: string | null) {
  const cnic = normalizeCnic(String(body.cnic ?? '')) ?? fail(400, 'CNIC must be 13 digits, such as 35202-1234567-1');
  const clash = c.db.staff.find((s) => s.cnic === cnic && s.id !== id);
  if (clash) fail(409, `${clash.name} is already registered with this CNIC.`);
  return {
    name: need(body.name, 'Name'), phone: need(body.phone, 'Contact number'), email: need(body.email, 'Email').toLowerCase(), cnic,
    address: String(body.address ?? ''), photo: String(body.photo ?? ''), designation: need(body.designation, 'Designation'),
    joiningDate: isDate(body.joiningDate) ? body.joiningDate : fail(400, 'Joining date is required.'),
    salary: body.salary === null || body.salary === undefined || body.salary === '' ? null : whole(body.salary, 'Salary'),
    status: body.status ?? 'active', schedule: scheduleFrom(body.schedule),
  };
}
function access(c: Ctx, body: any) {
  const roleIds: string[] = body.roleIds ?? [];
  const grants: string[] = (body.grants ?? []).filter((p: string) => ALL_PERMISSIONS.includes(p));
  const denies: string[] = (body.denies ?? []).filter((p: string) => ALL_PERMISSIONS.includes(p));
  assertMayGrant(c, [...c.db.roles.filter((r) => roleIds.includes(r.id)).flatMap((r) => r.permissions), ...grants]);
  return { roleIds, grants, denies };
}
route('POST', 'staff', 'staff.create', (c) => {
  const staff = { id: uid(), createdAt: nowIso(), userId: null, portalEnabled: false, hasCnicFront: false, hasCnicBack: false, ...staffFields(c, c.body, null), ...access(c, c.body) };
  c.db.staff.push(staff);
  audit(c, 'staff', 'create', staff.id, null, { name: staff.name });
  return staff;
});
function guardTarget(c: Ctx, staffId: string) {
  const s = find(c.db.staff, staffId, 'Staff member');
  if (s.userId === c.user.id && !c.user.isSuperAdmin) fail(403, 'You cannot change your own access.');
  return s;
}
route('PATCH', 'staff/:id', 'staff.update', (c) => {
  const s = find(c.db.staff, c.params[0], 'Staff member');
  const before = { ...s, photo: undefined };
  const merged = { ...s, ...c.body };
  const changesAccess = ['roleIds', 'grants', 'denies'].some((k) => c.body[k] !== undefined && JSON.stringify(c.body[k]) !== JSON.stringify((s as any)[k]));
  if (changesAccess) { guardTarget(c, s.id); Object.assign(s, access(c, merged)); }
  Object.assign(s, staffFields(c, merged, s.id));
  const user = c.db.users.find((u) => u.id === s.userId);
  if (user) Object.assign(user, { name: s.name, email: s.email });
  audit(c, 'staff', 'update', s.id, before, { ...s, photo: undefined });
  return s;
});
route('POST', 'staff/:id/access', 'staff.update', (c) => {
  const s = guardTarget(c, c.params[0]);
  const enabled = !!c.body.enabled;
  const password = c.body.password ? String(c.body.password) : '';
  if (password) { const problem = passwordProblem(password); if (problem) fail(400, problem); }
  let user = c.db.users.find((u) => u.id === s.userId);
  if (enabled && !user) {
    if (!password) fail(400, 'Set a password to create the login.');
    if (c.db.users.some((u) => u.email === s.email)) fail(409, 'Another login already uses this email.');
    user = { id: uid(), name: s.name, email: s.email, password, isSuperAdmin: false, staffId: s.id };
    c.db.users.push(user);
    s.userId = user.id;
  } else if (user && password) user.password = password;
  s.portalEnabled = enabled;
  audit(c, 'staff', enabled ? (password ? 'access_password_set' : 'access_enabled') : 'access_disabled', s.id);
  return staffView(c.db, s.id);
});
route('POST', 'staff/:id/revoke-sessions', 'staff.update', (c) => {
  audit(c, 'staff', 'sessions_revoked', find(c.db.staff, c.params[0], 'Staff member').id);
  return { revoked: 0 };
});
const documentKind = (kind: string) => (kind === 'cnic_front' || kind === 'cnic_back' ? kind : fail(400, 'Unknown document.'));
const flag = (kind: 'cnic_front' | 'cnic_back') => (kind === 'cnic_front' ? 'hasCnicFront' : 'hasCnicBack');
route('GET', 'staff/:id/documents/:kind', 'staff.update', (c) => {
  const s = find(c.db.staff, c.params[0], 'Staff member');
  const data = c.db.documents[`${s.id}:${documentKind(c.params[1])}`] ?? fail(404, 'No image has been uploaded.');
  return { kind: c.params[1], data, uploadedByName: '', createdAt: nowIso() };
});
route('POST', 'staff/:id/documents/:kind', 'staff.update', (c) => {
  const s = find(c.db.staff, c.params[0], 'Staff member');
  const kind = documentKind(c.params[1]);
  const data = String(c.body.data ?? '');
  if (!/^data:image\/(png|jpeg);base64,/.test(data) || data.length > 540_000) fail(400, 'The card image must be a PNG or JPEG under 400 KB');
  const replaced = s[flag(kind)];
  c.db.documents[`${s.id}:${kind}`] = data;
  s[flag(kind)] = true;
  audit(c, 'staff', replaced ? 'document_replaced' : 'document_uploaded', s.id, null, { kind });
  return s;
});
route('DELETE', 'staff/:id/documents/:kind', 'staff.update', (c) => {
  const s = find(c.db.staff, c.params[0], 'Staff member');
  const kind = documentKind(c.params[1]);
  delete c.db.documents[`${s.id}:${kind}`];
  s[flag(kind)] = false;
  audit(c, 'staff', 'document_removed', s.id, null, { kind });
  return s;
});
route('GET', 'staff/:id/activity', 'staff.update', (c) => {
  const s = find(c.db.staff, c.params[0], 'Staff member');
  return c.db.audit.filter((a) => a.userName === s.name).slice(0, 100);
});
route('GET', 'roles', ['roles.manage', 'staff.view'], (c) => c.db.roles);
const roleFields = (c: Ctx) => {
  const permissions = (c.body.permissions ?? []).filter((p: string) => ALL_PERMISSIONS.includes(p));
  assertMayGrant(c, permissions);
  return { name: need(c.body.name, 'Role name'), description: String(c.body.description ?? ''), permissions };
};
route('POST', 'roles', 'roles.manage', (c) => {
  const role = { id: uid(), ...roleFields(c) };
  if (c.db.roles.some((r) => r.name.toLowerCase() === role.name.toLowerCase())) fail(409, 'A role with this name exists.');
  c.db.roles.push(role);
  audit(c, 'roles', 'create', role.id, null, role);
  return role;
});
route('PATCH', 'roles/:id', 'roles.manage', (c) => {
  const role = find(c.db.roles, c.params[0], 'Role');
  const before = { ...role };
  assertMayGrant(c, role.permissions);
  Object.assign(role, roleFields(c));
  audit(c, 'roles', 'update', role.id, before, role);
  return role;
});
route('DELETE', 'roles/:id', 'roles.manage', (c) => {
  const role = find(c.db.roles, c.params[0], 'Role');
  if (c.db.staff.some((s) => s.roleIds.includes(role.id))) fail(409, 'Staff still have this role. Reassign them first.');
  c.db.roles = c.db.roles.filter((r) => r.id !== role.id);
  audit(c, 'roles', 'delete', role.id, role, null);
  return { ok: true };
});

// ---- Attendance ----
function range(c: Ctx) {
  const f = filtersFrom(c.db, c.query);
  return { from: f.from, to: f.to, staffId: f.staffId };
}
function attendanceData(db: DemoDb, from: string, to: string, staffId?: string) {
  const records = db.attendance.filter((r) => r.date >= from && r.date <= to && (!staffId || r.staffId === staffId))
    .sort((a, b) => b.checkIn.localeCompare(a.checkIn));
  const people = db.staff.filter((s) => !staffId || s.id === staffId);
  return { records, days: summarizeDays(records, db.staff, db.settings), summary: summarizeStaff(records, people, db.settings, from, to) };
}
route('GET', 'attendance', 'attendance.view', (c) => { const r = range(c); return attendanceData(c.db, r.from, r.to, r.staffId); });
route('GET', 'attendance/me', ['attendance.view_own', 'attendance.self'], (c) => {
  if (!c.user.staffId) return { records: [], days: [], summary: [], open: false };
  const r = range(c);
  const data = attendanceData(c.db, r.from, r.to, c.user.staffId);
  return { ...data, open: c.db.attendance.some((a) => a.staffId === c.user.staffId && !a.checkOut && Date.now() - Date.parse(a.checkIn) < c.db.settings.maxShiftHours * 3_600_000) };
});
route('GET', 'attendance/today', 'attendance.view', (c) => {
  const today = dayKey(new Date(), c.db.settings.timezone);
  const days = summarizeDays(c.db.attendance.filter((r) => r.date === today), c.db.staff, c.db.settings);
  return c.db.staff.filter((s) => s.status === 'active').map((s) => {
    const day = days.find((d) => d.staffId === s.id);
    const shift = shiftFor(s, today, c.db.settings);
    return {
      staffId: s.id, staffName: s.name, designation: s.designation,
      status: day ? (day.lastOut ? 'out' : 'in') : shift ? 'absent' : 'off',
      shiftStart: shift?.start ?? null, shiftEnd: shift?.end ?? null,
      firstIn: day?.firstIn ?? null, lastOut: day?.lastOut ?? null, lateMinutes: day?.lateMinutes ?? 0,
      earlyMinutes: day?.earlyMinutes ?? 0, minutes: day?.minutes ?? 0,
    };
  });
});
function applyScan(db: DemoDb, staffId: string, source: 'biometric' | 'self', byName: string, at = new Date()) {
  const staff = find(db.staff, staffId, 'Staff member');
  if (staff.status !== 'active') fail(409, `${staff.name} is not an active staff member.`);
  const recent = db.attendance.filter((r) => r.staffId === staffId && at.getTime() - Date.parse(r.checkIn) < 3 * 86_400_000);
  const decision = decideScan(recent, at, db.settings);
  if (decision.action === 'ignore') return { outcome: 'ignored', reason: decision.reason, staffName: staff.name };
  if (decision.action === 'check_in') {
    db.attendance.push({ id: uid(), staffId, staffName: staff.name, date: decision.date, checkIn: at.toISOString(), checkOut: null, source, outSource: null, remarks: '', reason: '', createdByName: byName });
  } else {
    const record = db.attendance.find((r) => r.id === decision.recordId)!;
    record.checkOut = at.toISOString();
    record.outSource = source;
  }
  const event = decision.action === 'check_in' ? 'Check-in' : 'Check-out';
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: db.settings.timezone, hour: '2-digit', minute: '2-digit' }).format(at);
  notify(db, 'attendance', `${event}: ${staff.name}`, `${time}, successfully recorded`, 'notifications.attendance');
  return { outcome: decision.action, staffName: staff.name, reason: '' };
}
route('POST', 'attendance/simulate', 'devices.manage', (c) => applyScan(c.db, c.body.staffId, 'biometric', 'Device'));
route('POST', 'attendance/self', 'attendance.self', (c) => {
  if (!c.user.staffId) fail(400, 'Your login is not linked to a staff profile.');
  const result = applyScan(c.db, c.user.staffId!, 'self', c.user.name);
  if (result.outcome === 'ignored') fail(409, result.reason);
  audit(c, 'attendance', 'self_' + result.outcome, c.user.staffId!);
  return result;
});
function manualTimes(c: Ctx, staffId: string, date: string, inTime: string, outTime: string, skipId?: string) {
  const tz = c.db.settings.timezone;
  if (!isDate(date) || !/^\d{2}:\d{2}$/.test(inTime || '')) fail(400, 'Date and check-in time are required.');
  const checkIn = localToUtc(date, inTime, tz);
  const checkOut = outTime ? localToUtc(outTime <= inTime ? addDays(date, 1) : date, outTime, tz) : null;
  if (checkIn.getTime() > Date.now() || (checkOut && checkOut.getTime() > Date.now())) fail(400, 'Attendance cannot be in the future.');
  if (checkOut && checkOut.getTime() - checkIn.getTime() > c.db.settings.maxShiftHours * 3_600_000) fail(400, 'That is longer than the maximum shift.');
  const end = checkOut?.getTime() ?? checkIn.getTime() + 1;
  const clash = c.db.attendance.some((r) => r.id !== skipId && r.staffId === staffId
    && checkIn.getTime() < (r.checkOut ? Date.parse(r.checkOut) : Date.parse(r.checkIn) + 1) && end > Date.parse(r.checkIn));
  if (clash) fail(409, 'This overlaps an existing entry for the same person.');
  return { date, checkIn: checkIn.toISOString(), checkOut: checkOut?.toISOString() ?? null };
}
route('POST', 'attendance/manual', 'attendance.manage', (c) => {
  const staff = find(c.db.staff, c.body.staffId, 'Staff member');
  const times = manualTimes(c, staff.id, c.body.date, c.body.checkIn, c.body.checkOut);
  const record = {
    id: uid(), staffId: staff.id, staffName: staff.name, ...times, source: 'manual' as const,
    outSource: times.checkOut ? ('manual' as const) : null, remarks: String(c.body.remarks ?? ''),
    reason: need(c.body.reason, 'Reason'), createdByName: c.user.name,
  };
  c.db.attendance.push(record);
  audit(c, 'attendance', 'manual_create', record.id, null, record);
  notify(c.db, 'attendance', `Manual attendance: ${staff.name}`, `Recorded by ${c.user.name}`, 'attendance.view');
  return record;
});
route('PATCH', 'attendance/:id', 'attendance.manage', (c) => {
  const record = find(c.db.attendance, c.params[0], 'Attendance entry');
  const before = { ...record };
  const reason = need(c.body.reason, 'Reason');
  const times = manualTimes(c, record.staffId, c.body.date, c.body.checkIn, c.body.checkOut, record.id);
  Object.assign(record, times, { reason, remarks: String(c.body.remarks ?? record.remarks), source: 'manual', outSource: times.checkOut ? 'manual' : null, createdByName: c.user.name });
  audit(c, 'attendance', 'manual_update', record.id, before, record);
  return record;
});

// ---- Devices ----
const deviceView = (db: DemoDb) => db.devices.map((d) => ({ ...d, online: d.active && d.type === 'simulator', mappingCount: db.mappings.filter((m) => m.deviceId === d.id).length }));
const demoKey = () => `demo_${uid()}${uid()}`;
route('GET', 'devices', 'devices.manage', (c) => deviceView(c.db));
route('POST', 'devices', 'devices.manage', (c) => {
  const device = { id: uid(), name: need(c.body.name, 'Name'), type: c.body.type ?? 'generic', serialNumber: need(c.body.serialNumber, 'Serial number'), active: true, lastSeenAt: null };
  if (c.db.devices.some((d) => d.serialNumber === device.serialNumber)) fail(409, 'A device with this serial number exists.');
  c.db.devices.push(device);
  audit(c, 'devices', 'create', device.id, null, device);
  return { ...device, apiKey: demoKey() };
});
route('PATCH', 'devices/:id', 'devices.manage', (c) => {
  const d = find(c.db.devices, c.params[0], 'Device');
  if (c.body.name !== undefined) d.name = need(c.body.name, 'Name');
  if (c.body.active !== undefined) d.active = !!c.body.active;
  audit(c, 'devices', 'update', d.id, null, d);
  return d;
});
route('POST', 'devices/:id/rotate-key', 'devices.manage', (c) => ({ apiKey: demoKey(), id: find(c.db.devices, c.params[0], 'Device').id }));
route('POST', 'devices/:id/sync', 'devices.manage', (c) => ({ queued: c.db.mappings.filter((m) => m.deviceId === c.params[0]).length }));
route('GET', 'devices/:id/mappings', 'devices.manage', (c) => c.db.mappings.filter((m) => m.deviceId === c.params[0])
  .map((m) => ({ ...m, staffName: c.db.staff.find((s) => s.id === m.staffId)?.name ?? '' })));
route('POST', 'devices/:id/mappings', 'devices.manage', (c) => {
  const device = find(c.db.devices, c.params[0], 'Device');
  const staff = find(c.db.staff, c.body.staffId, 'Staff member');
  const deviceUserId = need(c.body.deviceUserId, 'Device user number');
  if (c.db.mappings.some((m) => m.deviceId === device.id && (m.deviceUserId === deviceUserId || m.staffId === staff.id))) fail(409, 'That number or staff member is already linked on this device.');
  const mapping = { id: uid(), deviceId: device.id, deviceUserId, staffId: staff.id };
  c.db.mappings.push(mapping);
  audit(c, 'devices', 'map', device.id, null, mapping);
  return mapping;
});
route('DELETE', 'devices/:id/mappings/:mappingId', 'devices.manage', (c) => {
  c.db.mappings = c.db.mappings.filter((m) => !(m.id === c.params[1] && m.deviceId === c.params[0]));
  audit(c, 'devices', 'unmap', c.params[0]);
  return { ok: true };
});

// ---- Dashboard and reports ----
route('GET', 'dashboard', 'dashboard.view', (c) => dashboard({
  transactions: c.db.transactions, customers: c.db.customers, expenses: c.db.expenses, settings: c.db.settings,
  filters: filtersFrom(c.db, c.query), granularity: (c.query.granularity || 'day') as Granularity,
  today: dayKey(new Date(), c.db.settings.timezone),
}));
function report(c: Ctx) {
  const type = c.params[0];
  if (!can(c.user, reportPermission(type))) fail(403, 'You do not have access to this report.');
  return buildReport(type, {
    transactions: c.db.transactions, customers: c.db.customers, staff: c.db.staff, attendance: c.db.attendance,
    settings: c.db.settings, filters: filtersFrom(c.db, c.query),
  });
}
route('GET', 'reports/:type', 'reports.view', report);
route('GET', 'reports/:type/export', 'reports.export', (c) => {
  const data = report(c);
  audit(c, 'reports', 'export', c.params[0], null, c.query);
  return data;
});

// ---- Expenses and inventory ----
route('GET', 'expenses', 'expenses.view', (c) => {
  const f = filtersFrom(c.db, c.query);
  return c.db.expenses.filter((e) => e.date >= f.from && e.date <= f.to).sort((a, b) => b.date.localeCompare(a.date));
});
const expenseFields = (b: any) => ({
  date: isDate(b.date) ? b.date : fail(400, 'Date is required.'), category: need(b.category, 'Category'),
  description: String(b.description ?? ''), amount: whole(b.amount, 'Amount', 1),
});
route('POST', 'expenses', 'expenses.manage', (c) => {
  const e = { id: uid(), voided: false, createdByName: c.user.name, ...expenseFields(c.body) };
  c.db.expenses.push(e);
  audit(c, 'expenses', 'create', e.id, null, e);
  return e;
});
route('PATCH', 'expenses/:id', 'expenses.manage', (c) => {
  const e = find(c.db.expenses, c.params[0], 'Expense');
  if (e.voided) fail(409, 'A voided expense cannot be edited.');
  const before = { ...e };
  Object.assign(e, expenseFields({ ...e, ...c.body }));
  audit(c, 'expenses', 'update', e.id, before, e);
  return e;
});
route('POST', 'expenses/:id/void', 'expenses.manage', (c) => {
  const e = find(c.db.expenses, c.params[0], 'Expense');
  e.voided = true;
  audit(c, 'expenses', 'void', e.id);
  return e;
});
route('GET', 'products', 'inventory.view', (c) => c.db.products);
const productFields = (b: any) => ({
  name: need(b.name, 'Name'), category: String(b.category ?? ''), unit: String(b.unit || 'unit'),
  lowStockAt: whole(b.lowStockAt || 0, 'Low-stock level'), active: b.active !== false,
});
route('POST', 'products', 'inventory.manage', (c) => {
  const p = { id: uid(), stock: 0, ...productFields(c.body) };
  c.db.products.push(p);
  audit(c, 'inventory', 'create', p.id, null, p);
  return p;
});
route('PATCH', 'products/:id', 'inventory.manage', (c) => {
  const p = find(c.db.products, c.params[0], 'Product');
  Object.assign(p, productFields({ ...p, ...c.body }));
  audit(c, 'inventory', 'update', p.id, null, p);
  return p;
});
route('POST', 'products/:id/movements', 'inventory.manage', (c) => {
  const p = find(c.db.products, c.params[0], 'Product');
  const quantity = whole(c.body.quantity, 'Quantity', 1);
  const delta = c.body.type === 'purchase' ? quantity : -quantity;
  if (p.stock + delta < 0) fail(400, 'Not enough stock.');
  p.stock += delta;
  audit(c, 'inventory', c.body.type, p.id, null, { quantity, note: c.body.note });
  if (p.stock <= p.lowStockAt && delta < 0) notify(c.db, 'stock', `Low stock: ${p.name}`, `${p.stock} ${p.unit} left`, 'inventory.view');
  return p;
});

// ---- Notifications and audit ----
route('GET', 'notifications', '', (c) => {
  const mine = c.db.notifications.filter((n) => !n.permission || can(c.user, n.permission))
    .map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, createdAt: n.createdAt, read: n.readBy.includes(c.user.id) }));
  return { items: mine.slice(0, 30), unread: mine.filter((n) => !n.read).length };
});
route('POST', 'notifications/read', '', (c) => {
  c.db.notifications.forEach((n) => { if (!n.readBy.includes(c.user.id)) n.readBy.push(c.user.id); });
  return { ok: true };
});
route('GET', 'audit', 'audit.view', (c) => {
  const s = (c.query.search ?? '').toLowerCase();
  return paginate(c.db.audit.filter((a) => (!c.query.module || a.module === c.query.module)
    && (!s || `${a.userName} ${a.action} ${a.module}`.toLowerCase().includes(s))), c.query);
});

// ---- Entry point ----
export async function demoRequest(method: string, path: string, query: Record<string, string>, body: any): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 60));
  const db = load();
  const done = <T>(value: T) => { save(); return structuredClone(value); };

  if (path === 'auth/login') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const u = db.users.find((x) => x.email === email && x.password === body.password);
    const user = u ? sessionUser(db, u.id) : null;
    if (!user) return fail(401, 'Email or password is incorrect.');
    db.sessionUserId = user.id;
    audit({ db, user }, 'auth', 'login', user.id);
    return done({ user });
  }
  if (path === 'auth/logout') { db.sessionUserId = null; return done({ ok: true }); }
  const user = sessionUser(db, db.sessionUserId) ?? fail(401, 'Please sign in.');
  if (path === 'auth/me') return done({ user });
  if (path === 'auth/change-password') {
    const u = db.users.find((x) => x.id === user.id)!;
    if (u.password !== body.currentPassword) fail(400, 'Current password is incorrect.');
    const problem = passwordProblem(String(body.newPassword ?? ''));
    if (problem) fail(400, problem);
    u.password = body.newPassword;
    return done({ ok: true });
  }
  // Exact paths win over ":id" patterns.
  const matching = routes.filter((r) => r.method === method && r.pattern.test(path));
  const match = matching.find((r) => !r.dynamic) ?? matching[0];
  if (!match) return fail(404, 'Not found.');
  if (match.permission.length && !match.permission.some((p) => can(user, p))) {
    return fail(403, 'You do not have permission to do this.');
  }
  const params = match.pattern.exec(path)!.slice(1);
  return done(match.handler({ db, user, body: body ?? {}, query, params }));
}
