'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import type { Customer, StampEntry, Transaction } from '@/core/types';
import { isLoyaltyOn } from '@/core/loyalty';
import { StampCard } from '@/lib/loyalty';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { TransactionModal, useTransactionColumns } from '@/lib/transaction';
import { FormModal, PageHeader, Status, Table, useLoad } from '@/lib/ui';

const KINDS: Record<StampEntry['kind'], string> = { earn: 'Visit', redeem: 'Free reward', reverse: 'Sale cancelled', adjust: 'Changed by hand' };

export default function CustomerProfile() {
  const app = useApp();
  const { id } = useParams<{ id: string }>();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<Transaction | null>(null);
  const columns = useTransactionColumns(false);
  const data = useLoad(() => api<{ customer: Customer; transactions: Transaction[] }>(`customers/${id}`), [id]);
  const c = data.data?.customer;
  const program = app.settings.loyalty;
  const stamps = useLoad(() => api<{ stamps: number; entries: StampEntry[] }>(`customers/${id}/stamps`), [id, data.data]);
  const [adjusting, setAdjusting] = useState(false);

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
          {(isLoyaltyOn(program) || (stamps.data?.entries.length ?? 0) > 0) && (
            <section className="panel mb-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2>Loyalty stamps</h2>
                  {stamps.data && <StampCard stamps={stamps.data.stamps} required={program.stampsRequired} />}
                  {stamps.data && stamps.data.stamps >= program.stampsRequired && <span className="font-bold text-ok">Free reward ready</span>}
                </div>
                {app.can('loyalty.adjust') && <button className="btn btn-sm" onClick={() => setAdjusting(true)}>Add or remove stamps</button>}
              </div>
              {(stamps.data?.entries.length ?? 0) > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold text-petrol">Stamp history</summary>
                  <Table rows={stamps.data!.entries} columns={[
                    { header: 'Date', cell: (e) => app.dateTime(e.createdAt) },
                    { header: 'What', cell: (e) => <>{KINDS[e.kind]}{e.reason && <span className="hint block">{e.reason}</span>}</> },
                    { header: 'Receipt', cell: (e) => e.receiptNo ?? '' },
                    { header: 'Stamps', num: true, cell: (e) => <strong className={e.change < 0 ? 'text-danger' : 'text-ok'}>{e.change > 0 ? `+${e.change}` : e.change}</strong> },
                    { header: 'By', cell: (e) => e.byName },
                  ]} />
                </details>
              )}
            </section>
          )}
          {adjusting && (
            <FormModal title="Add or remove stamps" initial={{ change: 1, reason: '' }} onClose={() => setAdjusting(false)} done="Stamps updated"
              fields={[
                { key: 'change', label: 'Stamps to add (use a minus sign to remove, e.g. -1)', type: 'number', required: true, full: true },
                { key: 'reason', label: 'Reason', required: true, full: true, hint: 'For example: carried over from the paper card.' },
              ]}
              onSubmit={async (body) => { await api(`customers/${id}/stamps`, { method: 'POST', body }); await stamps.reload(); }} />
          )}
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
