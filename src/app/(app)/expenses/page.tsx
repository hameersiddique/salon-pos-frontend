'use client';
import { useState } from 'react';
import type { Expense } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Badge, FilterBar, FormModal, PageHeader, Status, Table, useAction, useLoad, useRange } from '@/lib/ui';

export default function Expenses() {
  const app = useApp();
  const [filters, setFilters] = useRange('this_month');
  const [editing, setEditing] = useState<Partial<Expense> | null>(null);
  const { run } = useAction();
  const { preset, ...query } = filters;
  const list = useLoad(() => api<Expense[]>('expenses', { query }), [JSON.stringify(query)]);
  const manage = app.can('expenses.manage');
  const total = (list.data ?? []).filter((e) => !e.voided).reduce((a, e) => a + e.amount, 0);

  return (
    <>
      <PageHeader title="Expenses">
        {manage && <button className="btn btn-primary" onClick={() => setEditing({ date: app.today() })}>Record expense</button>}
      </PageHeader>
      <FilterBar filters={filters} set={setFilters} />
      <p className="mb-3 font-extrabold">Total: {app.money(total)}</p>
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          <Table rows={list.data ?? []} empty="No expenses in this period." columns={[
            { header: 'Date', cell: (e) => e.date },
            { header: 'Category', cell: (e) => <strong>{e.category}</strong> },
            { header: 'Description', cell: (e) => e.description },
            { header: 'Amount', num: true, cell: (e) => (e.voided ? <s>{app.money(e.amount)}</s> : app.money(e.amount)) },
            { header: 'Recorded by', cell: (e) => e.createdByName },
            { header: '', cell: (e) => (e.voided ? <Badge tone="danger">Voided</Badge> : manage && (
              <div className="flex justify-end gap-1">
                <button className="btn btn-sm" onClick={() => setEditing(e)}>Edit</button>
                <button className="btn btn-sm btn-danger" onClick={async () => {
                  if (confirm('Void this expense? It stays on record but no longer counts.') && await run(() => api(`expenses/${e.id}/void`, { method: 'POST' }), 'Voided')) void list.reload();
                }}>Void</button>
              </div>
            )) },
          ]} />
        </Status>
      </div>
      {editing && (
        <FormModal title={editing.id ? 'Edit expense' : 'Record expense'} initial={editing} onClose={() => setEditing(null)}
          fields={[
            { key: 'date', label: 'Date', type: 'date', required: true },
            { key: 'category', label: 'Category', type: 'select', required: true, options: [['', 'Choose…'], ...app.settings.expenseCategories.map((c) => [c, c] as [string, string])] },
            { key: 'amount', label: `Amount (${app.settings.currency})`, type: 'money', required: true, full: true },
            { key: 'description', label: 'Description', type: 'textarea' },
          ]}
          onSubmit={async (body) => {
            await api(editing.id ? `expenses/${editing.id}` : 'expenses', { method: editing.id ? 'PATCH' : 'POST', body });
            await list.reload();
          }} />
      )}
    </>
  );
}
