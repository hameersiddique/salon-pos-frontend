'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { Customer, Transaction } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { TransactionModal, useTransactionColumns } from '@/lib/transaction';
import { FormModal, PageHeader, Status, Table, useLoad } from '@/lib/ui';

export default function CustomerProfile() {
  const app = useApp();
  const { id } = useParams<{ id: string }>();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<Transaction | null>(null);
  const columns = useTransactionColumns(false);
  const data = useLoad(() => api<{ customer: Customer; transactions: Transaction[] }>(`customers/${id}`), [id]);
  const c = data.data?.customer;

  return (
    <Status error={data.error} loading={!data.data && data.loading}>
      {c && (
        <>
          <PageHeader title={c.name}>
            <Link className="btn" href="/customers">All customers</Link>
            {app.can('customers.update') && <button className="btn btn-primary" onClick={() => setEditing(true)}>Edit</button>}
          </PageHeader>
          <dl className="panel mb-4 grid grid-cols-2 gap-4 p-4 md:grid-cols-6">
            {[['Contact', c.phone], ['Registered', app.date(c.createdAt)], ['Visits', c.totalVisits], ['Total spent', app.money(c.totalSpent)],
              ['Last visit', c.lastVisitAt ? app.date(c.lastVisitAt) : 'Never'], ['Status', c.status]].map(([label, value]) => (
              <div key={label}><dt className="hint">{label}</dt><dd className="font-bold">{value}</dd></div>
            ))}
            {c.notes && <div className="col-span-full"><dt className="hint">Notes</dt><dd>{c.notes}</dd></div>}
          </dl>
          <h2 className="mb-2">Service history</h2>
          <div className="panel"><Table columns={columns} rows={data.data!.transactions} onRow={setOpen} empty="No visits yet." /></div>
          {open && <TransactionModal tx={open} onClose={() => setOpen(null)} onChanged={data.reload} />}
          {editing && (
            <FormModal title="Edit customer" initial={c} onClose={() => setEditing(false)}
              fields={[
                { key: 'name', label: 'Name', required: true }, { key: 'phone', label: 'Contact number', required: true },
                { key: 'status', label: 'Status', type: 'select', required: true, options: [['active', 'Active'], ['inactive', 'Inactive'], ['blocked', 'Blocked']] },
                { key: 'notes', label: 'Notes', type: 'textarea' },
              ]}
              onSubmit={async (body) => { await api(`customers/${id}`, { method: 'PATCH', body }); await data.reload(); }} />
          )}
        </>
      )}
    </Status>
  );
}
