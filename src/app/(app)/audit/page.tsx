'use client';
import { useState } from 'react';
import type { AuditLog } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Modal, PageHeader, Pager, Status, Table, useLoad } from '@/lib/ui';

type Page = { items: AuditLog[]; total: number; page: number; pageSize: number };
const MODULES = ['auth', 'customers', 'services', 'deals', 'discounts', 'transactions', 'receipts', 'attendance', 'staff', 'roles', 'devices', 'expenses', 'inventory', 'settings', 'reports'];

export default function Audit() {
  const app = useApp();
  const [module, setModule] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<AuditLog | null>(null);
  const list = useLoad(() => api<Page>('audit', { query: { module, search, page } }), [module, search, page]);

  return (
    <>
      <PageHeader title="Audit log">
        <select aria-label="Module" className="input !w-44" value={module} onChange={(e) => { setModule(e.target.value); setPage(1); }}>
          <option value="">All modules</option>
          {MODULES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <input aria-label="Search audit log" className="input !w-56" placeholder="User or action" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </PageHeader>
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          {list.data && (
            <>
              <Table rows={list.data.items} onRow={setOpen} empty="Nothing recorded yet." columns={[
                { header: 'When', cell: (a) => app.dateTime(a.createdAt) },
                { header: 'User', cell: (a) => a.userName },
                { header: 'Module', cell: (a) => a.module },
                { header: 'Action', cell: (a) => a.action.replace(/_/g, ' ') },
                { header: 'Record', cell: (a) => <code className="text-[12px]">{a.recordId}</code> },
                { header: 'IP address', cell: (a) => a.ip },
              ]} />
              <Pager {...list.data} onPage={setPage} />
            </>
          )}
        </Status>
      </div>
      {open && (
        <Modal title={`${open.module}: ${open.action.replace(/_/g, ' ')}`} onClose={() => setOpen(null)} wide>
          <p className="mb-2">{open.userName}, {app.dateTime(open.createdAt)}, from {open.ip}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['Previous value', open.before], ['New value', open.after]] as const).map(([label, value]) => (
              <div key={label}>
                <div className="font-bold">{label}</div>
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md bg-porcelain p-2 text-[12px]">{value ? JSON.stringify(value, null, 2) : 'None'}</pre>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
