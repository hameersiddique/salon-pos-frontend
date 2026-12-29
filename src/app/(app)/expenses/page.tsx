'use client';
import { useState } from 'react';
import type { Expense } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useManyBranches } from '@/lib/branch';
import { Badge, FilterBar, FormModal, PageHeader, Status, Table, useAction, useLoad, useRange } from '@/lib/ui';

export default function Expenses() {
  const app = useApp();
  const [filters, setFilters] = useRange('this_month');
  const [editing, setEditing] = useState<Partial<Expense> | null>(null);
  const { run } = useAction();
  const { preset, ...query } = filters;
  const list = useLoad(() => api<Expense[]>('expenses', { query }), [JSON.stringify(query)]);
  const manage = app.can('expenses.manage');
  const many = useManyBranches();
  // A new expense is recorded in the chosen branch; with "All branches" one has to be chosen first.
  const canRecord = manage && !!app.currentBranch?.active;
  const total = (list.data ?? []).filter((e) => !e.voided).reduce((a, e) => a + e.amount, 0);

  return (
    <>
      <PageHeader title="Expenses">
        {manage && (
          <button className="btn btn-primary" disabled={!canRecord} title={canRecord ? undefined : 'Choose an open branch at the top of the screen first'}
            onClick={() => setEditing({ date: app.today(), paidFromDrawer: true })}>
            Record expense{many && app.currentBranch ? ` at ${app.currentBranch.name}` : ''}
          </button>
        )}
      </PageHeader>
      <FilterBar filters={filters} set={setFilters} />
      <p className="mb-3 font-extrabold">Total: {app.money(total)}</p>
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          <Table rows={list.data ?? []} empty="No expenses in this period." columns={[
            { header: 'Date', cell: (e) => e.date },
            ...(many ? [{ header: 'Branch', cell: (e: Expense) => e.branchName }] : []),
            { header: 'Category', cell: (e) => <strong>{e.category}</strong> },
            { header: 'Description', cell: (e) => e.description },
            { header: 'Amount', num: true, cell: (e) => (e.voided ? <s>{app.money(e.amount)}</s> : app.money(e.amount)) },
            { header: 'Paid from', cell: (e) => (e.paidFromDrawer ? 'Cash drawer' : 'Elsewhere') },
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
            { key: 'paidFromDrawer', label: 'Paid with cash from the counter drawer', type: 'checkbox', full: true,
              hint: 'The day-end cash count then expects this much less in the drawer. Once that count is closed, the amount cannot be changed.' },
          ]}
          onSubmit={async (body) => {
            await api(editing.id ? `expenses/${editing.id}` : 'expenses', { method: editing.id ? 'PATCH' : 'POST', body });
            await list.reload();
          }} />
      )}
    </>
  );
}
