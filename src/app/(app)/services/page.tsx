'use client';
import { useState } from 'react';
import type { Deal, Service } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { CrudList } from '@/lib/crud';
import { Badge, FormModal, PageHeader, Status, Table, Tabs, useAction, useLoad, type FieldDef } from '@/lib/ui';

type DealView = Deal & { original: number; price: number; available: boolean };

export default function ServicesAndDeals() {
  const app = useApp();
  const [tab, setTab] = useState<'services' | 'deals'>('services');
  const perms = { canCreate: app.can('catalog.create'), canUpdate: app.can('catalog.update'), canDelete: app.can('catalog.delete') };

  return (
    <>
      <PageHeader title="Services and deals" />
      <Tabs value={tab} onChange={setTab} items={[['services', 'Services'], ['deals', 'Deals']]} />
      {tab === 'services' ? (
        <CrudList<Service> title="Services" hideTitle noun="service" path="services" {...perms} defaults={{ active: true }}
          columns={[
            { header: 'Service', cell: (s) => <><strong>{s.name}</strong>{s.description && <div className="hint">{s.description}</div>}</> },
            { header: 'Price', num: true, cell: (s) => app.money(s.price) },
            { header: 'Duration', num: true, cell: (s) => (s.durationMin ? `${s.durationMin} min` : '') },
            { header: 'Status', cell: (s) => <Badge tone={s.active ? 'ok' : 'plain'}>{s.active ? 'Active' : 'Inactive'}</Badge> },
            { header: 'Updated', cell: (s) => app.date(s.updatedAt) },
          ]}
          fields={[
            { key: 'name', label: 'Service name', required: true, full: true },
            { key: 'price', label: `Base price (${app.settings.currency})`, type: 'money', required: true },
            { key: 'durationMin', label: 'Duration in minutes', type: 'number' },
            { key: 'description', label: 'Description', type: 'textarea' },
            { key: 'active', label: 'Active', type: 'checkbox' },
          ]} />
      ) : <Deals {...perms} />}
    </>
  );
}

function Deals({ canCreate, canUpdate, canDelete }: { canCreate: boolean; canUpdate: boolean; canDelete: boolean }) {
  const app = useApp();
  const data = useLoad(() => Promise.all([api<DealView[]>('deals'), api<Service[]>('services')]), []);
  const [editing, setEditing] = useState<Partial<Deal> | null>(null);
  const [items, setItems] = useState<Record<string, number>>({});
  const { run } = useAction();
  const [deals = [], services = []] = data.data ?? [];

  const open = (deal: Partial<Deal>) => {
    setItems(Object.fromEntries((deal.items ?? []).map((i) => [i.serviceId, i.quantity])));
    setEditing(deal);
  };
  const original = Object.entries(items).reduce((a, [id, q]) => a + (services.find((s) => s.id === id)?.price ?? 0) * q, 0);

  const fields: FieldDef[] = [
    { key: 'name', label: 'Deal name', required: true, full: true },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'discountType', label: 'Discount type', type: 'select', required: true,
      options: [['none', 'No discount'], ['fixed', 'Fixed amount off'], ['percent', 'Percentage off'], ['price', 'Custom deal price']] },
    { key: 'fixedValue', label: `Amount off (${app.settings.currency})`, type: 'money', required: true, show: (v) => v.discountType === 'fixed' },
    { key: 'percentValue', label: 'Percent off', type: 'percent', required: true, show: (v) => v.discountType === 'percent' },
    { key: 'priceValue', label: `Deal price (${app.settings.currency})`, type: 'money', required: true, show: (v) => v.discountType === 'price' },
    { key: 'startDate', label: 'Start date', type: 'date' }, { key: 'endDate', label: 'Expiry date', type: 'date' },
    { key: 'promoPrice', label: 'Promotional price (optional)', type: 'money', full: true, hint: 'Used instead of the deal price during the promotion, if lower.' },
    { key: 'promoStart', label: 'Promotion from', type: 'date' }, { key: 'promoEnd', label: 'Promotion until', type: 'date' },
    { key: 'maxTotalUses', label: 'Total use limit', type: 'number' }, { key: 'maxUsesPerCustomer', label: 'Limit per customer', type: 'number' },
    { key: 'active', label: 'Active', type: 'checkbox' },
  ];

  return (
    <>
      {canCreate && <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={() => open({ active: true, discountType: 'fixed' })}>Add deal</button></div>}
      <div className="panel">
        <Status error={data.error} loading={!data.data && data.loading}>
          <Table rows={deals} empty="No deals yet." columns={[
            { header: 'Deal', cell: (d) => <><strong>{d.name}</strong><div className="hint">{d.items.map((i) => `${services.find((s) => s.id === i.serviceId)?.name ?? 'Removed'}${i.quantity > 1 ? ` x${i.quantity}` : ''}`).join(', ')}</div></> },
            { header: 'Original', num: true, cell: (d) => app.money(d.original) },
            { header: 'Discount', num: true, cell: (d) => app.money(d.original - d.price) },
            { header: 'Deal price', num: true, cell: (d) => <strong>{app.money(d.price)}</strong> },
            { header: 'Valid', cell: (d) => (d.startDate || d.endDate ? `${d.startDate ?? '…'} to ${d.endDate ?? '…'}` : 'Always') },
            { header: 'Status', cell: (d) => <Badge tone={d.available ? 'ok' : 'plain'}>{d.available ? 'On sale' : d.active ? 'Not available' : 'Inactive'}</Badge> },
            { header: '', cell: (d) => (
              <div className="flex justify-end gap-1">
                {canUpdate && <button className="btn btn-sm" onClick={() => open(d)}>Edit</button>}
                {canDelete && <button className="btn btn-sm btn-danger" onClick={async () => {
                  if (confirm('Delete this deal? Past bills keep their details.') && await run(() => api(`deals/${d.id}`, { method: 'DELETE' }), 'Deleted')) void data.reload();
                }}>Delete</button>}
              </div>
            ) },
          ]} />
        </Status>
      </div>
      {editing && (
        <FormModal title={editing.id ? 'Edit deal' : 'Add deal'} fields={fields} onClose={() => setEditing(null)}
          initial={{ ...editing, fixedValue: editing.discountType === 'fixed' ? editing.discountValue : null,
            percentValue: editing.discountType === 'percent' ? editing.discountValue : null,
            priceValue: editing.discountType === 'price' ? editing.discountValue : null }}
          onSubmit={async ({ fixedValue, percentValue, priceValue, ...body }) => {
            await api(editing.id ? `deals/${editing.id}` : 'deals', {
              method: editing.id ? 'PATCH' : 'POST',
              body: { ...body, discountValue: fixedValue ?? percentValue ?? priceValue ?? 0,
                items: Object.entries(items).filter(([, q]) => q > 0).map(([serviceId, quantity]) => ({ serviceId, quantity })) },
            });
            await data.reload();
          }}>
          <fieldset className="mt-3">
            <legend className="label">Included services (set a quantity)</legend>
            <div className="max-h-48 overflow-y-auto rounded-md border border-line">
              {services.filter((s) => s.active || items[s.id]).map((s) => (
                <label key={s.id} className="flex items-center justify-between gap-2 border-b border-line px-2 py-1 last:border-0">
                  <span>{s.name} <span className="hint">{app.money(s.price)}</span></span>
                  <input type="number" min={0} max={20} className="input !w-20" value={items[s.id] ?? 0} onChange={(e) => setItems({ ...items, [s.id]: Math.max(0, Math.trunc(Number(e.target.value))) })} />
                </label>
              ))}
            </div>
            <div className="mt-1 font-bold">Original total: {app.money(original)}</div>
          </fieldset>
        </FormModal>
      )}
    </>
  );
}
