// Dashboard and financial figures. Pure functions over transactions, used by the API.
import { allocate } from './money';
import type { Customer, Expense, Settings, Transaction } from './types';
import { addDays, datesBetween, dayKey, weekday } from './util';

export type Filters = {
  from: string; to: string;
  /** Who created the sale. */
  staffUserId?: string;
  /** Who did the service. */
  servedById?: string;
  serviceId?: string; dealId?: string;
  method?: string; status?: string;
};

export type Granularity = 'day' | 'week' | 'month' | 'year';

export type NetLine = {
  type: 'service' | 'deal'; refId: string; name: string; quantity: number;
  revenue: number; dealDiscount: number; components: { serviceId: string; name: string; quantity: number; revenue: number }[];
};

/** A transaction with bill-level discounts and refunds spread over its lines, so totals reconcile. */
export type Sale = {
  tx: Transaction; day: string; revenue: number; dealDiscount: number; loyaltyDiscount: number; customerDiscount: number;
  manualDiscount: number; tax: number; refunded: number; lines: NetLine[];
};

export function matches(tx: Transaction, f: Filters, timeZone: string): boolean {
  const day = dayKey(tx.createdAt, timeZone);
  if (day < f.from || day > f.to) return false;
  if (f.staffUserId && tx.staffUserId !== f.staffUserId) return false;
  if (f.servedById && tx.servedByStaffId !== f.servedById) return false;
  if (f.method && tx.paymentMethod !== f.method) return false;
  if (f.status ? tx.status !== f.status : tx.status === 'cancelled') return false;
  if (f.serviceId && !tx.lines.some((l) => l.components.some((c) => c.serviceId === f.serviceId))) return false;
  if (f.dealId && !tx.lines.some((l) => l.type === 'deal' && l.refId === f.dealId)) return false;
  return true;
}

export function toSales(transactions: Transaction[], f: Filters, timeZone: string): Sale[] {
  return transactions.filter((t) => matches(t, f, timeZone)).map((tx) => {
    const cancelled = tx.status === 'cancelled';
    const revenueTotal = cancelled ? 0 : tx.total - tx.refunded;
    const lineRevenue = allocate(revenueTotal, tx.lines.map((l) => l.net));
    const customer = allocate(tx.customerDiscount, tx.lines.map((l) => l.net));
    const manual = allocate(tx.manualDiscount, tx.lines.map((l) => l.net));
    const tax = allocate(tx.total ? Math.round((tx.tax * revenueTotal) / tx.total) : 0, tx.lines.map((l) => l.net));
    let lines: NetLine[] = tx.lines.map((l, i) => {
      const parts = allocate(lineRevenue[i], l.components.map((c) => c.unitPrice * c.quantity));
      return {
        type: l.type, refId: l.refId, name: l.name, quantity: l.quantity,
        revenue: lineRevenue[i], dealDiscount: l.dealDiscount,
        components: l.components.map((c, j) => ({
          serviceId: c.serviceId, name: c.name, quantity: c.quantity, revenue: parts[j],
        })),
      };
    });
    const keep = lines.map((_, i) => i);
    let selected = keep;
    if (f.dealId) selected = selected.filter((i) => lines[i].type === 'deal' && lines[i].refId === f.dealId);
    if (f.serviceId) {
      selected = selected.filter((i) => lines[i].components.some((c) => c.serviceId === f.serviceId));
    }
    const sum = (list: number[]) => selected.reduce((a, i) => a + list[i], 0);
    let revenue = sum(lineRevenue);
    let dealDiscount = sum(tx.lines.map((l) => l.dealDiscount));
    let loyaltyDiscount = sum(tx.lines.map((l) => l.loyaltyDiscount ?? 0));
    let customerDiscount = cancelled ? 0 : sum(customer);
    let manualDiscount = cancelled ? 0 : sum(manual);
    let taxAmount = sum(tax);
    lines = selected.map((i) => lines[i]);
    if (f.serviceId) {
      // Only the chosen service's share of each line.
      const share = (value: number) => {
        const got = lines.reduce((a, l) => a + l.components.filter((c) => c.serviceId === f.serviceId)
          .reduce((b, c) => b + c.revenue, 0), 0);
        return revenue ? Math.round((value * got) / revenue) : 0;
      };
      const serviceRevenue = share(revenue);
      [dealDiscount, loyaltyDiscount, customerDiscount, manualDiscount, taxAmount] =
        [share(dealDiscount), share(loyaltyDiscount), share(customerDiscount), share(manualDiscount), share(taxAmount)];
      lines = lines.map((l) => {
        const components = l.components.filter((c) => c.serviceId === f.serviceId);
        return { ...l, components, revenue: components.reduce((a, c) => a + c.revenue, 0) };
      });
      revenue = serviceRevenue;
    }
    return {
      tx, day: dayKey(tx.createdAt, timeZone), revenue,
      dealDiscount: cancelled ? 0 : dealDiscount, loyaltyDiscount: cancelled ? 0 : loyaltyDiscount,
      customerDiscount, manualDiscount, tax: taxAmount,
      refunded: tx.refunded, lines,
    };
  });
}

export function bucket(day: string, granularity: Granularity): string {
  if (granularity === 'year') return day.slice(0, 4);
  if (granularity === 'month') return day.slice(0, 7);
  if (granularity === 'week') return addDays(day, -weekday(day));
  return day;
}

export type Ranked = { id: string; name: string; quantity: number; revenue: number; dealDiscount: number };

function rank(entries: Ranked[]): Ranked[] {
  const map = new Map<string, Ranked>();
  entries.forEach((e) => {
    const current = map.get(e.id) ?? { ...e, quantity: 0, revenue: 0, dealDiscount: 0 };
    current.quantity += e.quantity;
    current.revenue += e.revenue;
    current.dealDiscount += e.dealDiscount;
    map.set(e.id, current);
  });
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

export const byService = (sales: Sale[]) => rank(sales.flatMap((s) => s.tx.status === 'cancelled' ? [] :
  s.lines.flatMap((l) => l.components.map((c) => ({
    id: c.serviceId, name: c.name, quantity: c.quantity, revenue: c.revenue, dealDiscount: 0,
  })))));

export const byDeal = (sales: Sale[]) => rank(sales.flatMap((s) => s.tx.status === 'cancelled' ? [] :
  s.lines.filter((l) => l.type === 'deal').map((l) => ({
    id: l.refId, name: l.name, quantity: l.quantity, revenue: l.revenue, dealDiscount: l.dealDiscount,
  }))));

export function dashboard(input: {
  transactions: Transaction[]; customers: Customer[]; expenses: Expense[]; settings: Settings;
  filters: Filters; granularity: Granularity; today: string;
  /** The server passes these so it need not load every old bill and customer. */
  firstVisits?: Map<string, string>; customerCount?: number;
}) {
  const { transactions, customers, expenses, settings, filters, granularity, today } = input;
  const tz = settings.timezone;
  const sales = toSales(transactions, filters, tz);
  const counted = sales.filter((s) => s.tx.status !== 'cancelled');
  const sum = (pick: (s: Sale) => number, list = counted) => list.reduce((a, s) => a + pick(s), 0);
  const revenue = sum((s) => s.revenue);

  const firstVisit = input.firstVisits ?? new Map<string, string>();
  if (!input.firstVisits) {
    transactions.filter((t) => t.status !== 'cancelled').forEach((t) => {
      const day = dayKey(t.createdAt, tz);
      const current = firstVisit.get(t.customerId);
      if (!current || day < current) firstVisit.set(t.customerId, day);
    });
  }

  const salesByKey = new Map<string, Sale[]>();
  counted.forEach((s) => {
    const key = bucket(s.day, granularity);
    const list = salesByKey.get(key);
    if (list) list.push(s); else salesByKey.set(key, [s]);
  });
  const spentByKey = new Map<string, number>();
  expenses.filter((e) => !e.voided && e.date >= filters.from && e.date <= filters.to).forEach((e) => {
    const key = bucket(e.date, granularity);
    spentByKey.set(key, (spentByKey.get(key) ?? 0) + e.amount);
  });

  const keys = [...new Set(datesBetween(filters.from, filters.to).map((d) => bucket(d, granularity)))];
  const series = keys.map((key) => {
    const list = salesByKey.get(key) ?? [];
    const ids = [...new Set(list.map((s) => s.tx.customerId))];
    const fresh = ids.filter((id) => bucket(firstVisit.get(id) ?? '', granularity) === key
      && (firstVisit.get(id) ?? '') >= filters.from).length;
    const value = sum((s) => s.revenue, list);
    const spent = spentByKey.get(key) ?? 0;
    return {
      key, revenue: value, transactions: list.length, visits: list.length,
      average: list.length ? Math.round(value / list.length) : 0,
      newCustomers: fresh, returningCustomers: ids.length - fresh,
      expenses: spent, profit: value - spent,
    };
  });

  // "Today / this week / month / year" cards honour every filter except the date range.
  const periodRevenue = (from: string) =>
    toSales(transactions, { ...filters, from, to: today }, tz)
      .filter((s) => s.tx.status !== 'cancelled').reduce((a, s) => a + s.revenue, 0);

  const methods = rank(counted.map((s) => ({
    id: s.tx.paymentMethod,
    name: settings.paymentMethods.find((m) => m.code === s.tx.paymentMethod)?.name ?? s.tx.paymentMethod,
    quantity: 1, revenue: s.revenue, dealDiscount: 0,
  })));

  // Expenses belong to the salon as a whole, so profit is only meaningful without sales filters.
  const narrowed = !!(filters.staffUserId || filters.servedById || filters.serviceId || filters.dealId || filters.method || filters.status);
  const expenseTotal = expenses
    .filter((e) => !e.voided && e.date >= filters.from && e.date <= filters.to)
    .reduce((a, e) => a + e.amount, 0);

  const discounts = {
    deal: sum((s) => s.dealDiscount), loyalty: sum((s) => s.loyaltyDiscount),
    customer: sum((s) => s.customerDiscount), manual: sum((s) => s.manualDiscount),
  };

  return {
    kpis: {
      revenue, transactions: counted.length,
      totalCustomers: input.customerCount ?? customers.length,
      customersServed: new Set(counted.map((s) => s.tx.customerId)).size,
      discountTotal: discounts.deal + discounts.loyalty + discounts.customer + discounts.manual,
      dealDiscount: discounts.deal, loyaltyDiscount: discounts.loyalty, customerDiscount: discounts.customer, manualDiscount: discounts.manual,
      average: counted.length ? Math.round(revenue / counted.length) : 0,
      refunded: sum((s) => s.refunded, sales), tax: sum((s) => s.tax),
      expenses: narrowed ? null : expenseTotal,
      netProfit: narrowed ? null : revenue - sum((s) => s.tax) - expenseTotal,
      today: periodRevenue(today),
      week: periodRevenue(addDays(today, -weekday(today))),
      month: periodRevenue(today.slice(0, 8) + '01'),
      year: periodRevenue(today.slice(0, 4) + '-01-01'),
    },
    series, byService: byService(sales), byDeal: byDeal(sales), byMethod: methods,
  };
}

export type DashboardData = ReturnType<typeof dashboard>;
