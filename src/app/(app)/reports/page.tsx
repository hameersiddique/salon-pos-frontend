'use client';
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { REPORTS, reportPermission, type Report } from '@/core/reports';
import type { Customer, Deal, Service } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { downloadCsv, downloadXlsx } from '@/lib/export';
import { FilterBar, PageHeader, Status, useAction, useLoad, useRange } from '@/lib/ui';

/** More rows than this make the screen sluggish. Excel, CSV and PDF still include every row. */
const ON_SCREEN = 500;

export default function Reports() {
  const app = useApp();
  const groups = REPORTS.map((g) => ({ ...g, items: g.items.filter(([k]) => app.can(reportPermission(k))) })).filter((g) => g.items.length);
  const [type, setType] = useState(groups[0]?.items[0]?.[0] ?? '');
  const [filters, setFilters] = useRange('this_month');
  const { busy, run } = useAction();
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get('type');
    if (wanted) setType(wanted);
  }, []);

  // Customers are searched on the server: a busy salon has far more than one list can hold.
  const [customerSearch, setCustomerSearch] = useState('');
  const found = useLoad(async () => (type === 'customer_history' && app.can('customers.view')
    ? (await api<{ items: Customer[] }>('customers', { query: { search: customerSearch.trim(), pageSize: 100 } })).items : []), [type, customerSearch]);

  const options = useLoad(() => Promise.all([
    api<{ users: { id: string; name: string }[]; staff: { id: string; name: string }[] }>('staff/options'),
    app.can('catalog.view') ? api<Service[]>('services') : Promise.resolve([] as Service[]),
    app.can('catalog.view') ? api<Deal[]>('deals') : Promise.resolve([] as Deal[]),
  ]), []);
  const [people, services, deals] = options.data ?? [{ users: [], staff: [] }, [], []];
  const [picked, setPicked] = useState<[string, string] | null>(null);
  const customerOptions: [string, string][] = (found.data ?? []).map((c) => [c.id, `${c.name} (${c.phone})`]);
  // Keep the chosen customer listed while searching for another.
  if (picked && filters.customerId === picked[0] && !customerOptions.some(([id]) => id === picked[0])) customerOptions.unshift(picked);

  const { preset, ...query } = filters;
  const data = useLoad(() => api<Report>(`reports/${type}`, { query }), [type, JSON.stringify(query)]);
  const report = data.data;
  const name = `${type}_${filters.from}_${filters.to}`;

  const exportAs = (format: 'csv' | 'xlsx' | 'pdf') => run(async () => {
    // A separate call, so the server checks the export permission and records it.
    const full = await api<Report>(`reports/${type}/export`, { query });
    if (format === 'csv') downloadCsv(full, name, app.settings.precision);
    if (format === 'xlsx') await downloadXlsx(full, name, app.settings.precision);
    if (format === 'pdf') {
      flushSync(() => setPrinting(true)); // put every row on the page first
      window.addEventListener('afterprint', () => setPrinting(false), { once: true });
      window.print(); // choose "Save as PDF"; handles Arabic text correctly
    }
  });

  const attendance = type.startsWith('attendance');
  const selects = attendance
    ? [{ key: 'staffId', all: 'All staff', options: people.staff.map((s) => [s.id, s.name]) as [string, string][] }]
    : [
      { key: 'servedById', all: 'Served by: all staff', options: people.staff.map((s) => [s.id, s.name]) as [string, string][] },
      { key: 'staffUserId', all: 'Created by: anyone', options: people.users.map((u) => [u.id, u.name]) as [string, string][] },
      { key: 'serviceId', all: 'All services', options: services.map((s) => [s.id, s.name]) as [string, string][] },
      { key: 'dealId', all: 'All deals', options: deals.map((d) => [d.id, d.name]) as [string, string][] },
      { key: 'method', all: 'All payment methods', options: app.settings.paymentMethods.map((m) => [m.code, m.name]) as [string, string][] },
      ...(type === 'customer_history' ? [{ key: 'customerId', all: 'All customers', options: customerOptions }] : []),
    ];

  const totals = report?.columns.map((c) => (c.type === 'money' && c.key !== 'average' ? report.rows.reduce((a, r) => a + Number(r[c.key]), 0) : null));

  return (
    <>
      <style>{'@media print { @page { size: A4 landscape; } }'}</style>
      <PageHeader title="Reports">
        <select aria-label="Report" className="input !w-64" value={type} onChange={(e) => setType(e.target.value)}>
          {groups.map((g) => <optgroup key={g.group} label={g.group}>{g.items.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}
        </select>
        {app.can('reports.export') && (
          <>
            <button className="btn" disabled={busy || !report} onClick={() => exportAs('xlsx')}>Excel</button>
            <button className="btn" disabled={busy || !report} onClick={() => exportAs('csv')}>CSV</button>
            <button className="btn" disabled={busy || !report} onClick={() => exportAs('pdf')}>PDF / Print</button>
          </>
        )}
      </PageHeader>
      {type === 'customer_history' && app.can('customers.view') && (
        <input type="search" aria-label="Find customer" className="input no-print mb-2 !w-full sm:!w-80" placeholder="Find a customer by name or number"
          value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} />
      )}
      <FilterBar filters={filters} selects={selects} set={(patch) => {
        if (patch.customerId) setPicked(customerOptions.find(([id]) => id === patch.customerId) ?? null);
        setFilters(patch);
      }} />
      <Status error={data.error} loading={!report && data.loading}>
        {report && (
          <div className="panel print-pad">
            <div className="hidden print:block">
              <h1>{app.settings.salonName}: {report.title}</h1>
              <p>{filters.from} to {filters.to}</p>
            </div>
            {report.rows.length === 0 ? <p className="p-6 text-center text-muted">No data for these filters.</p> : (
              <div className="overflow-x-auto print:overflow-visible">
                <table className="tbl">
                  <thead><tr>{report.columns.map((c) => <th key={c.key} className={c.type === 'text' ? '' : 'num'}>{c.label}</th>)}</tr></thead>
                  <tbody>
                    {(printing ? report.rows : report.rows.slice(0, ON_SCREEN)).map((row, i) => (
                      <tr key={i}>{report.columns.map((c) => <td key={c.key} className={c.type === 'text' ? '' : 'num'}>{c.type === 'money' ? app.money(Number(row[c.key])) : row[c.key]}</td>)}</tr>
                    ))}
                  </tbody>
                  {totals?.some((t) => t !== null) && (
                    <tfoot><tr>{totals.map((t, i) => <td key={i} className="num font-extrabold">{i === 0 ? 'Total' : t === null ? '' : app.money(t)}</td>)}</tr></tfoot>
                  )}
                </table>
                {!printing && report.rows.length > ON_SCREEN && (
                  <p className="p-4 text-center text-muted">
                    Showing the first {ON_SCREEN.toLocaleString('en')} of {report.rows.length.toLocaleString('en')} rows. Totals cover all of them, and Excel, CSV and PDF / Print include every row.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Status>
    </>
  );
}
