'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { Transaction } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { TransactionModal, useTransactionColumns } from '@/lib/transaction';
import { FilterBar, PageHeader, Pager, Status, Table, useLoad, useRange } from '@/lib/ui';

type Page = { items: Transaction[]; total: number; page: number; pageSize: number };

export default function Transactions() {
  const app = useApp();
  const [filters, setFilters] = useRange('this_month');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Transaction | null>(null);
  const columns = useTransactionColumns();
  const { preset, ...query } = filters;
  const list = useLoad(() => api<Page>('transactions', { query: { ...query, search, page } }), [JSON.stringify(query), search, page]);
  const options = useLoad(async () => (app.can('reports.view') || app.can('dashboard.view') || app.can('transactions.view')
    ? api<{ users: { id: string; name: string }[]; staff: { id: string; name: string }[] }>('staff/options') : { users: [], staff: [] }), []);

  return (
    <>
      <PageHeader title="Transactions">
        <input aria-label="Search transactions" className="input !w-64" placeholder="Receipt, name or number" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        {app.can('transactions.export') && app.can('reports.export') && <Link className="btn" href="/reports?type=transactions">Export</Link>}
      </PageHeader>
      <FilterBar filters={filters} set={(p) => { setFilters(p); setPage(1); }} selects={[
        { key: 'servedById', all: 'Served by: all staff', options: (options.data?.staff ?? []).map((s) => [s.id, s.name]) },
        { key: 'staffUserId', all: 'Created by: anyone', options: (options.data?.users ?? []).map((u) => [u.id, u.name]) },
        { key: 'method', all: 'All payment methods', options: app.settings.paymentMethods.map((m) => [m.code, m.name]) },
        { key: 'status', all: 'All statuses', options: [['completed', 'Completed'], ['partially_refunded', 'Partially refunded'], ['refunded', 'Refunded'], ['cancelled', 'Cancelled']] },
      ]} />
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          {list.data && (
            <>
              <Table columns={columns} rows={list.data.items} onRow={setOpen} empty="No transactions match these filters." />
              <Pager {...list.data} onPage={setPage} />
            </>
          )}
        </Status>
      </div>
      {open && <TransactionModal tx={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
}
