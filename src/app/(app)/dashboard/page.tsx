'use client';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DashboardData, Granularity, Ranked } from '@/core/analytics';
import { fromMillis } from '@/core/money';
import type { Deal, Service } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { FilterBar, PageHeader, Status, useLoad, useRange } from '@/lib/ui';

// Validated pair for colour-blind readers; single-series charts use the first.
const ONE = '#00897b';
const TWO = '#c0760f';
const axis = { stroke: '#8a999c', tick: { fill: '#55666a', fontSize: 12 }, tickLine: false };

type Series = { key: string; name: string; color: string };

function Panel({ title, rows, columns, children }: { title: string; rows: Record<string, unknown>[]; columns: [string, string, ((v: any) => React.ReactNode)?][]; children: React.ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <section className="panel min-w-0 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2>{title}</h2>
        <button className="btn btn-sm" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {!rows.length ? <p className="py-10 text-center text-muted">No data for this selection.</p> : table ? (
        <div className="max-h-64 overflow-auto">
          <table className="tbl">
            <thead><tr>{columns.map(([k, l], i) => <th key={k} className={i ? 'num' : ''}>{l}</th>)}</tr></thead>
            <tbody>{rows.map((r, n) => <tr key={n}>{columns.map(([k, , f], i) => <td key={k} className={i ? 'num' : ''}>{f ? f(r[k]) : String(r[k])}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : <div className="h-64">{children}</div>}
    </section>
  );
}

export default function Dashboard() {
  const app = useApp();
  const { money } = app;
  const [filters, setFilters] = useRange('this_month');
  const [granularity, setGranularity] = useState<Granularity>('day');
  const { preset, ...query } = filters;
  const data = useLoad(() => api<DashboardData>('dashboard', { query: { ...query, granularity } }), [JSON.stringify(query), granularity]);
  const options = useLoad(() => Promise.all([
    api<{ staff: { id: string; name: string }[] }>('staff/options'),
    app.can('catalog.view') ? api<Service[]>('services') : Promise.resolve([] as Service[]),
    app.can('catalog.view') ? api<Deal[]>('deals') : Promise.resolve([] as Deal[]),
  ]), []);
  const [people, services, deals] = options.data ?? [{ staff: [] }, [], []];
  const d = data.data;

  const compact = (v: number) => fromMillis(v, 0);
  const tooltip = <Tooltip formatter={(v, name) => [money(Number(v)), name]} contentStyle={{ borderRadius: 6, borderColor: '#d8e0e0' }} />;

  const timeChart = (rows: any[], series: Series[], formatter: (v: number) => string, tick: (v: number) => string) => (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ left: 0, right: 8, top: 4 }}>
        <CartesianGrid stroke="#ebf0f0" vertical={false} />
        <XAxis dataKey="key" {...axis} minTickGap={24} />
        <YAxis {...axis} axisLine={false} tickFormatter={tick} width={44} allowDecimals={false} />
        <Tooltip formatter={(v, name) => [formatter(Number(v)), name]} />
        {series.length > 1 && <Legend />}
        {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} dot={rows.length < 3} isAnimationActive={false} />)}
      </LineChart>
    </ResponsiveContainer>
  );

  const ranked = (title: string, rows: Ranked[], nameLabel: string) => (
    <Panel title={title} rows={rows} columns={[['name', nameLabel], ['quantity', 'Count'], ['revenue', 'Revenue', money]]}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows.slice(0, 8)} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid stroke="#ebf0f0" horizontal={false} />
          <XAxis type="number" {...axis} axisLine={false} tickFormatter={compact} />
          <YAxis type="category" dataKey="name" {...axis} width={140} />
          {tooltip}
          <Bar dataKey="revenue" name="Revenue" fill={ONE} radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </Panel>
  );

  const popular = (title: string, rows: Ranked[]) => (
    <section className="panel p-4">
      <h2 className="mb-2">{title}</h2>
      {rows.length === 0 ? <p className="text-muted">Nothing sold in this period.</p> : (
        <ol>
          {[...rows].sort((a, b) => b.quantity - a.quantity).slice(0, 5).map((r) => (
            <li key={r.id} className="flex justify-between border-b border-line py-1.5 last:border-0"><span>{r.name}</span><strong>{r.quantity}</strong></li>
          ))}
        </ol>
      )}
    </section>
  );

  return (
    <>
      <PageHeader title="Dashboard" />
      <FilterBar filters={filters} set={setFilters} selects={[
        { key: 'servedById', all: 'Served by: all staff', options: people.staff.map((s) => [s.id, s.name]) },
        { key: 'serviceId', all: 'All services', options: services.map((s) => [s.id, s.name]) },
        { key: 'dealId', all: 'All deals', options: deals.map((x) => [x.id, x.name]) },
        { key: 'method', all: 'All payment methods', options: app.settings.paymentMethods.map((m) => [m.code, m.name]) },
        { key: 'status', all: 'All except cancelled', options: [['completed', 'Completed'], ['partially_refunded', 'Partially refunded'], ['refunded', 'Refunded'], ['cancelled', 'Cancelled']] },
      ]} />
      <Status error={data.error} loading={!d && data.loading}>
        {d && (
          <div className="space-y-4">
            <section className="panel">
              <div className="grid gap-px overflow-hidden rounded-t-lg bg-line lg:grid-cols-[1.4fr_1fr_1fr]">
                <div className="bg-ink p-5 text-white">
                  <div className="text-white/70">Revenue, {filters.from} to {filters.to}</div>
                  <div className="num-strong mt-1 text-4xl font-extrabold tracking-tight">{money(d.kpis.revenue)}</div>
                  <div className="mt-2 text-white/70">After discounts and refunds</div>
                </div>
                <dl className="grid grid-cols-2 gap-3 bg-white p-4">
                  {[['Transactions', d.kpis.transactions], ['Average value', money(d.kpis.average)], ['Registered customers', d.kpis.totalCustomers], ['Customers served', d.kpis.customersServed]].map(([l, v]) => (
                    <div key={l}><dt className="hint">{l}</dt><dd className="num-strong text-lg font-extrabold">{v}</dd></div>
                  ))}
                </dl>
                <dl className="grid grid-cols-2 gap-3 bg-white p-4">
                  {[['Discounts given', money(d.kpis.discountTotal)], ['Deal discounts', money(d.kpis.dealDiscount)], ['Customer discounts', money(d.kpis.customerDiscount)], ['Manual discounts', money(d.kpis.manualDiscount)],
                    ...(d.kpis.loyaltyDiscount ? [['Free loyalty rewards', money(d.kpis.loyaltyDiscount)]] : [])].map(([l, v]) => (
                    <div key={l}><dt className="hint">{l}</dt><dd className="num-strong text-lg font-extrabold">{v}</dd></div>
                  ))}
                </dl>
              </div>
              <dl className="grid grid-cols-2 gap-3 border-t border-line p-4 md:grid-cols-4 xl:grid-cols-7">
                {[['Today', money(d.kpis.today)], ['This week', money(d.kpis.week)], ['This month', money(d.kpis.month)], ['This year', money(d.kpis.year)], ['Refunded', money(d.kpis.refunded)],
                  ['Expenses', d.kpis.expenses === null ? 'Clear filters' : money(d.kpis.expenses)], ['Net profit', d.kpis.netProfit === null ? 'Clear filters' : money(d.kpis.netProfit)]].map(([l, v]) => (
                  <div key={l}><dt className="hint">{l}</dt><dd className="num-strong font-extrabold">{v}</dd></div>
                ))}
              </dl>
            </section>

            <div className="flex items-center gap-2">
              <label htmlFor="granularity" className="font-semibold">Compare by</label>
              <select id="granularity" className="input !w-auto" value={granularity} onChange={(e) => setGranularity(e.target.value as Granularity)}>
                <option value="day">Day</option><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option>
              </select>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              <Panel title="Revenue over time" rows={d.series} columns={[['key', 'Period'], ['revenue', 'Revenue', money]]}>
                {timeChart(d.series, [{ key: 'revenue', name: 'Revenue', color: ONE }], money, compact)}
              </Panel>
              {d.kpis.expenses !== null && (
                <Panel title="Profit and expenses" rows={d.series} columns={[['key', 'Period'], ['expenses', 'Expenses', money], ['profit', 'Profit', money]]}>
                  {timeChart(d.series, [{ key: 'profit', name: 'Profit', color: ONE }, { key: 'expenses', name: 'Expenses', color: TWO }], money, compact)}
                </Panel>
              )}
              <Panel title="Average transaction value" rows={d.series} columns={[['key', 'Period'], ['average', 'Average', money]]}>
                {timeChart(d.series, [{ key: 'average', name: 'Average', color: ONE }], money, compact)}
              </Panel>
              <Panel title="Customer visits" rows={d.series} columns={[['key', 'Period'], ['visits', 'Visits']]}>
                {timeChart(d.series, [{ key: 'visits', name: 'Visits', color: ONE }], String, String)}
              </Panel>
              <Panel title="New and returning customers" rows={d.series} columns={[['key', 'Period'], ['newCustomers', 'New'], ['returningCustomers', 'Returning']]}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.series} margin={{ left: 0, right: 8 }}>
                    <CartesianGrid stroke="#ebf0f0" vertical={false} />
                    <XAxis dataKey="key" {...axis} minTickGap={24} />
                    <YAxis {...axis} axisLine={false} width={32} allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="returningCustomers" name="Returning" stackId="c" fill={ONE} stroke="#fff" strokeWidth={1} isAnimationActive={false} />
                    <Bar dataKey="newCustomers" name="New" stackId="c" fill={TWO} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </Panel>
              {ranked('Revenue by payment method', d.byMethod, 'Method')}
              {ranked('Revenue by service', d.byService, 'Service')}
              {ranked('Revenue by deal', d.byDeal, 'Deal')}
              {ranked('Discount distribution', [
                { id: 'deal', name: 'Deal discounts', quantity: 0, revenue: d.kpis.dealDiscount, dealDiscount: 0 },
                { id: 'cust', name: 'Customer discounts', quantity: 0, revenue: d.kpis.customerDiscount, dealDiscount: 0 },
                { id: 'manual', name: 'Manual discounts', quantity: 0, revenue: d.kpis.manualDiscount, dealDiscount: 0 },
              ].filter((r) => r.revenue > 0), 'Type')}
              <div className="grid gap-4 sm:grid-cols-2">{popular('Most popular services', d.byService)}{popular('Most popular deals', d.byDeal)}</div>
            </div>
          </div>
        )}
      </Status>
    </>
  );
}
