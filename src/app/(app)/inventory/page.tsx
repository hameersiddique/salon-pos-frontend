'use client';
import { useState } from 'react';
import type { Product } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useManyBranches } from '@/lib/branch';
import { CrudList } from '@/lib/crud';
import { Badge, FormModal } from '@/lib/ui';

export default function Inventory() {
  const app = useApp();
  const [moving, setMoving] = useState<{ product: Product; reload: () => void } | null>(null);
  const manage = app.can('inventory.manage');
  const many = useManyBranches();
  // Stock is counted per branch, so adding or using it needs one branch chosen.
  const here = app.currentBranch?.active ? app.currentBranch : null;

  return (
    <>
      <CrudList<Product> title={many ? `Inventory, ${app.currentBranch?.name ?? 'all branches'}` : 'Inventory'} path="products" noun="product" canCreate={manage} canUpdate={manage} canDelete={false}
        defaults={{ active: true, unit: 'unit', lowStockAt: 0 }}
        columns={[
          { header: 'Product', cell: (p) => <><strong>{p.name}</strong><div className="hint">{p.category}</div></> },
          { header: 'In stock', num: true, cell: (p) => (
            <>
              {p.stock} {p.unit}
              {many && !app.currentBranch && p.byBranch.length > 0 && (
                <div className="hint">{p.byBranch.map((b) => `${b.branchName} ${b.stock}`).join(' · ')}</div>
              )}
            </>
          ) },
          { header: 'Low-stock level', num: true, cell: (p) => p.lowStockAt },
          { header: 'Status', cell: (p) => !p.active ? <Badge>Inactive</Badge> : p.stock <= p.lowStockAt ? <Badge tone="warn">Low stock</Badge> : <Badge tone="ok">In stock</Badge> },
        ]}
        extra={(product, reload) => manage && (
          <button className="btn btn-sm" disabled={!here} title={here ? undefined : 'Choose an open branch at the top of the screen first'}
            onClick={() => setMoving({ product, reload })}>Add or use stock</button>
        )}
        fields={[
          { key: 'name', label: 'Product name', required: true, full: true },
          { key: 'category', label: 'Category' }, { key: 'unit', label: 'Unit (bottle, jar…)', required: true },
          { key: 'lowStockAt', label: 'Warn when stock is at or below', type: 'number', full: true },
          { key: 'active', label: 'Active', type: 'checkbox' },
        ]} />
      {moving && (
        <FormModal title={many && here ? `${moving.product.name} at ${here.name}` : moving.product.name} initial={{ type: 'purchase', quantity: 1 }} done="Stock updated" onClose={() => setMoving(null)}
          fields={[
            { key: 'type', label: 'Movement', type: 'select', required: true, options: [['purchase', 'Purchased (add)'], ['usage', 'Used (remove)'], ['adjust', 'Damaged or lost (remove)']] },
            { key: 'quantity', label: 'Quantity', type: 'number', required: true },
            { key: 'note', label: 'Note', full: true },
          ]}
          onSubmit={async (body) => {
            await api(`products/${moving.product.id}/movements`, { method: 'POST', body });
            moving.reload();
            void app.refreshNotifications();
          }} />
      )}
    </>
  );
}
