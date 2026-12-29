import { byDeal, byService, bucket, toSales, type Filters, type Granularity } from './analytics';
import { summarizeDays, summarizeStaff } from './attendance';
import type { AttendanceRecord, Customer, Settings, Staff, Transaction } from './types';
import { dayKey, zonedParts } from './util';

export type ColumnType = 'text' | 'money' | 'number';
export type Report = {
  title: string; columns: { key: string; label: string; type: ColumnType }[];
  rows: Record<string, string | number>[];
};

export const REPORTS: { group: string; items: [string, string][] }[] = [
  { group: 'Financial', items: [
    ['revenue_daily', 'Daily revenue'], ['revenue_weekly', 'Weekly revenue'],
    ['revenue_monthly', 'Monthly revenue'], ['revenue_yearly', 'Yearly revenue'],
    ['transactions', 'Transactions'], ['payment_methods', 'Payment methods'],
    ['discounts', 'Discounts'], ['refunds', 'Refunds'], ['staff_revenue', 'Revenue by staff (served by)'],
    ['branches', 'Revenue by branch'],
  ] },
  { group: 'Customers', items: [
    ['customers_all', 'Registered customers'], ['customers_new', 'New customers'],
    ['customers_returning', 'Returning customers'], ['customers_top', 'Visit frequency and spending'],
    ['customer_history', 'Service history'],
  ] },
  { group: 'Services and deals', items: [['services', 'Service performance'], ['deals', 'Deal usage and discounts']] },
  { group: 'Staff and attendance', items: [
    ['staff_performance', 'Staff performance'], ['attendance_daily', 'Attendance by day'],
    ['attendance_summary', 'Working hours summary'], ['attendance_late', 'Late arrivals'],
    ['attendance_early', 'Early departures'], ['attendance_missing', 'Missing check-outs'],
    ['attendance_source', 'Manual and biometric entries'],
  ] },
];

/** Which extra permission a report needs beyond reports.view. */
export function reportPermission(type: string): string {
  if (type.startsWith('attendance')) return 'attendance.view';
  if (type.startsWith('customer')) return 'customers.view';
  if (type === 'staff_performance') return 'staff.view';
  return 'transactions.view';
}

const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

export function buildReport(type: string, data: {
  transactions: Transaction[]; customers: Customer[]; staff: Staff[]; attendance: AttendanceRecord[];
  settings: Settings; filters: Filters & { staffId?: string; customerId?: string };
}): Report {
  const { transactions, customers, staff, settings, filters } = data;
  const tz = settings.timezone;
  const sales = toSales(transactions, filters, tz);
  const live = sales.filter((s) => s.tx.status !== 'cancelled');
  const title = REPORTS.flatMap((g) => g.items).find(([k]) => k === type)?.[1] ?? 'Report';
  const col = (key: string, label: string, t: ColumnType = 'text') => ({ key, label, type: t });
  const make = (columns: Report['columns'], rows: Report['rows']): Report => ({ title, columns, rows });
  const when = (iso: string) => { const p = zonedParts(iso, tz); return `${p.date} ${p.time}`; };
  const clock = (iso: string | null) => (iso ? zonedParts(iso, tz).time : '');
  const total = <T>(list: T[], pick: (x: T) => number) => list.reduce((a, x) => a + pick(x), 0);
  const group = <T>(list: T[], key: (x: T) => string) => {
    const map = new Map<string, T[]>();
    // Append in place: copying the list for every bill made long periods very slow.
    for (const x of list) {
      const k = key(x);
      const found = map.get(k);
      if (found) found.push(x); else map.set(k, [x]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  };

  if (type.startsWith('revenue_')) {
    const g: Granularity = ({ revenue_daily: 'day', revenue_weekly: 'week', revenue_monthly: 'month' } as
      Record<string, Granularity>)[type] ?? 'year';
    return make(
      [col('period', g === 'week' ? 'Week starting' : 'Period'), col('count', 'Transactions', 'number'),
        col('discounts', 'Discounts', 'money'), col('refunded', 'Refunded', 'money'),
        col('revenue', 'Revenue', 'money')],
      group(live, (s) => bucket(s.day, g)).map(([period, list]) => ({
        period, count: list.length,
        discounts: total(list, (s) => s.dealDiscount + s.loyaltyDiscount + s.customerDiscount + s.manualDiscount),
        refunded: total(list, (s) => s.refunded), revenue: total(list, (s) => s.revenue),
      })));
  }
  if (type === 'transactions' || type === 'customer_history') {
    const list = sales.filter((s) => !filters.customerId || s.tx.customerId === filters.customerId);
    return make(
      [col('number', 'Transaction'), col('receipt', 'Receipt'), col('date', 'Date'), col('customer', 'Customer'),
        col('phone', 'Contact'), col('items', 'Services and deals'), col('original', 'Original', 'money'),
        col('dealDiscount', 'Deal discount', 'money'), col('loyaltyDiscount', 'Loyalty reward', 'money'),
        col('customerDiscount', 'Customer discount', 'money'),
        col('manualDiscount', 'Manual discount', 'money'), col('total', 'Final', 'money'),
        col('refunded', 'Refunded', 'money'), col('method', 'Payment'), col('servedBy', 'Served by'),
        col('staff', 'Created by'), col('branch', 'Branch'), col('status', 'Status')],
      list.map(({ tx }) => ({
        number: tx.number, receipt: tx.receiptNo, date: when(tx.createdAt), customer: tx.customerName,
        phone: tx.customerPhone, items: tx.lines.map((l) => `${l.name} x${l.quantity}`).join(', '),
        original: tx.subtotal, dealDiscount: tx.dealDiscount, loyaltyDiscount: tx.loyaltyDiscount ?? 0, customerDiscount: tx.customerDiscount,
        manualDiscount: tx.manualDiscount, total: tx.total, refunded: tx.refunded, method: settings.paymentMethods.find((m) => m.code === tx.paymentMethod)?.name ?? tx.paymentMethod,
        servedBy: tx.servedByName, staff: tx.staffName, branch: tx.branchName ?? '', status: tx.status.replace('_', ' '),
      })));
  }
  if (type === 'branches') {
    return make([col('branch', 'Branch'), col('count', 'Transactions', 'number'), col('customers', 'Customers', 'number'),
      col('discounts', 'Discounts', 'money'), col('refunded', 'Refunded', 'money'), col('revenue', 'Revenue', 'money')],
      group(live, (s) => s.tx.branchName ?? '').map(([branch, list]) => ({
        branch, count: list.length, customers: new Set(list.map((s) => s.tx.customerId)).size,
        discounts: total(list, (s) => s.dealDiscount + s.loyaltyDiscount + s.customerDiscount + s.manualDiscount),
        refunded: total(list, (s) => s.refunded), revenue: total(list, (s) => s.revenue),
      })));
  }
  if (type === 'payment_methods') {
    return make([col('method', 'Method'), col('count', 'Transactions', 'number'), col('revenue', 'Revenue', 'money')],
      group(live, (s) => s.tx.paymentMethod).map(([code, list]) => ({
        method: settings.paymentMethods.find((m) => m.code === code)?.name ?? code,
        count: list.length, revenue: total(list, (s) => s.revenue),
      })));
  }
  if (type === 'discounts') {
    return make([col('date', 'Date'), col('receipt', 'Receipt'), col('customer', 'Customer'),
      col('deal', 'Deal discount', 'money'), col('loyalty', 'Loyalty reward', 'money'),
      col('rule', 'Customer rule'), col('cust', 'Customer discount', 'money'),
      col('manual', 'Manual discount', 'money'), col('reason', 'Manual reason'), col('staff', 'Given by')],
      live.filter((s) => s.dealDiscount + s.loyaltyDiscount + s.customerDiscount + s.manualDiscount > 0).map((s) => ({
        date: when(s.tx.createdAt), receipt: s.tx.receiptNo, customer: s.tx.customerName, deal: s.dealDiscount, loyalty: s.loyaltyDiscount,
        rule: s.tx.customerRuleName ?? '', cust: s.customerDiscount, manual: s.manualDiscount,
        reason: s.tx.manualReason, staff: s.tx.staffName,
      })));
  }
  if (type === 'refunds') {
    const rows = transactions.flatMap((tx) => tx.refunds.map((r) => ({ tx, r })))
      .filter(({ tx, r }) => {
        const day = dayKey(r.createdAt, tz);
        return day >= filters.from && day <= filters.to && (!filters.method || tx.paymentMethod === filters.method);
      })
      .map(({ tx, r }) => ({
        date: when(r.createdAt), receipt: tx.receiptNo, customer: tx.customerName, amount: r.amount,
        reason: r.reason, by: r.byName,
      }));
    return make([col('date', 'Date'), col('receipt', 'Receipt'), col('customer', 'Customer'),
      col('amount', 'Amount', 'money'), col('reason', 'Reason'), col('by', 'Processed by')], rows);
  }
  if (type === 'staff_revenue' || type === 'staff_performance') {
    const attended = summarizeStaff(data.attendance, staff, settings, filters.from, filters.to);
    return make(
      [col('staff', 'Staff'), col('count', 'Transactions', 'number'), col('customers', 'Customers', 'number'),
        col('revenue', 'Revenue', 'money'), col('average', 'Average', 'money'),
        ...(type === 'staff_performance' ? [col('days', 'Days present', 'number'), col('hours', 'Hours')] : [])],
      // Credited to whoever did the service; sales with no staff member chosen stay with their creator.
      group(live, (s) => s.tx.servedByStaffId ?? `user:${s.tx.staffUserId}`).map(([key, list]) => {
        const person = attended.find((a) => a.staffId === key);
        const revenue = total(list, (s) => s.revenue);
        return {
          staff: list[0].tx.servedByName || list[0].tx.staffName, count: list.length,
          customers: new Set(list.map((s) => s.tx.customerId)).size,
          revenue, average: Math.round(revenue / list.length),
          days: person?.presentDays ?? 0, hours: hours(person?.minutes ?? 0),
        };
      }));
  }
  if (type.startsWith('customers_')) {
    const visits = group(live, (s) => s.tx.customerId);
    const inRange = (c: Customer) => {
      const d = dayKey(c.createdAt, tz);
      return d >= filters.from && d <= filters.to;
    };
    const base = [col('name', 'Name'), col('phone', 'Contact'), col('registered', 'Registered')];
    const info = (c: Customer) => ({ name: c.name, phone: c.phone, registered: dayKey(c.createdAt, tz) });
    if (type === 'customers_all' || type === 'customers_new') {
      return make([...base, col('visits', 'Total visits', 'number'), col('spent', 'Total spent', 'money')],
        customers.filter((c) => type === 'customers_all' || inRange(c))
          .map((c) => ({ ...info(c), visits: c.totalVisits, spent: c.totalSpent })));
    }
    const byId = new Map(customers.map((c) => [c.id, c]));
    const rows = visits.map(([id, list]) => ({ c: byId.get(id), list }))
      .filter((x) => x.c && (type === 'customers_top' || x.c.totalVisits > 1))
      .map(({ c, list }) => ({
        ...info(c!), visits: list.length, spent: total(list, (s) => s.revenue),
        last: when(list.map((s) => s.tx.createdAt).sort().pop()!),
      }))
      .sort((a, b) => b.visits - a.visits || b.spent - a.spent);
    return make([...base, col('visits', 'Visits in period', 'number'), col('spent', 'Spent in period', 'money'),
      col('last', 'Last visit')], rows);
  }
  if (type === 'services') {
    return make([col('name', 'Service'), col('quantity', 'Times performed', 'number'), col('revenue', 'Revenue', 'money')],
      byService(sales).map((r) => ({ name: r.name, quantity: r.quantity, revenue: r.revenue })));
  }
  if (type === 'deals') {
    return make([col('name', 'Deal'), col('quantity', 'Times sold', 'number'),
      col('dealDiscount', 'Deal discount given', 'money'), col('revenue', 'Revenue', 'money')],
      byDeal(sales).map(({ name, quantity, dealDiscount, revenue }) => ({ name, quantity, dealDiscount, revenue })));
  }

  const records = data.attendance.filter((r) => r.date >= filters.from && r.date <= filters.to
    && (!filters.staffId || r.staffId === filters.staffId));
  if (type === 'attendance_summary') {
    return make([col('staff', 'Staff'), col('present', 'Days present', 'number'),
      col('expected', 'Working days', 'number'), col('pct', 'Attendance %', 'number'), col('hours', 'Hours'),
      col('overtime', 'Overtime'), col('late', 'Late days', 'number'), col('early', 'Early leaves', 'number'),
      col('missing', 'Missing check-outs', 'number')],
      summarizeStaff(records, staff.filter((s) => !filters.staffId || s.id === filters.staffId),
        settings, filters.from, filters.to).map((s) => ({
          staff: s.staffName, present: s.presentDays, expected: s.expectedDays, pct: s.attendancePct,
          hours: hours(s.minutes), overtime: hours(s.overtimeMinutes), late: s.lateDays, early: s.earlyDays,
          missing: s.missingCheckouts,
        })));
  }
  if (type === 'attendance_source') {
    return make([col('date', 'Date'), col('staff', 'Staff'), col('in', 'Check-in'), col('inSource', 'In via'),
      col('out', 'Check-out'), col('outSource', 'Out via'), col('reason', 'Reason'), col('by', 'Recorded by')],
      records.map((r) => ({ date: r.date, staff: r.staffName, in: clock(r.checkIn), inSource: r.source,
        out: clock(r.checkOut), outSource: r.outSource ?? '', reason: r.reason, by: r.createdByName })));
  }
  const days = summarizeDays(records, staff, settings).filter((d) =>
    type === 'attendance_late' ? d.lateMinutes > 0 :
      type === 'attendance_early' ? d.earlyMinutes > 0 :
        type === 'attendance_missing' ? d.missingCheckout : true);
  return make([col('date', 'Date'), col('staff', 'Staff'), col('in', 'First in'), col('out', 'Last out'),
    col('hours', 'Hours'), col('late', 'Late (min)', 'number'), col('early', 'Early (min)', 'number'),
    col('overtime', 'Overtime (min)', 'number')],
    days.map((d) => ({ date: d.date, staff: d.staffName, in: clock(d.firstIn), out: clock(d.lastOut),
      hours: hours(d.minutes), late: d.lateMinutes, early: d.earlyMinutes, overtime: d.overtimeMinutes })));
}
