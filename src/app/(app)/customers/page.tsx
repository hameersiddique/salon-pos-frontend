'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Customer } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Badge, FormModal, PageHeader, Pager, Status, Table, useLoad } from '@/lib/ui';

type Page = { items: Customer[]; total: number; page: number; pageSize: number };

export default function Customers() {
  const app = useApp();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const list = useLoad(() => api<Page>('customers', { query: { search, page } }), [search, page]);

  return (
    <>
      <PageHeader title="Customers">
        <input aria-label="Search customers" className="input !w-64" placeholder="Name or contact number" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {app.can('customers.create') && <button className="btn btn-primary" onClick={() => setAdding(true)}>Register customer</button>}
      </PageHeader>
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          {list.data && (
            <>
              <Table rows={list.data.items} onRow={(c) => router.push(`/customers/${c.id}`)} empty="No customers found." columns={[
                { header: 'Name', cell: (c) => <strong>{c.name}</strong> },
                { header: 'Contact', cell: (c) => c.phone },
                { header: 'Registered', cell: (c) => app.date(c.createdAt) },
                { header: 'Visits', num: true, cell: (c) => c.totalVisits },
                { header: 'Total spent', num: true, cell: (c) => app.money(c.totalSpent) },
                { header: 'Last visit', cell: (c) => (c.lastVisitAt ? app.date(c.lastVisitAt) : 'Never') },
                { header: 'Status', cell: (c) => <Badge tone={c.status === 'active' ? 'ok' : c.status === 'blocked' ? 'danger' : 'plain'}>{c.status}</Badge> },
              ]} />
              <Pager {...list.data} onPage={setPage} />
            </>
          )}
        </Status>
      </div>
      {adding && (
        <FormModal title="Register customer" done="Customer registered" onClose={() => setAdding(false)} initial={{}}
          fields={[{ key: 'name', label: 'Customer name', required: true }, { key: 'phone', label: 'Contact number', required: true }]}
          onSubmit={async (body) => { await api('customers', { method: 'POST', body }); await list.reload(); }} />
      )}
    </>
  );
}
