'use client';
import type { DiscountRule } from '@/core/types';
import { useApp } from '@/lib/app';
import { CrudList } from '@/lib/crud';
import { Badge } from '@/lib/ui';

const CONDITIONS: [string, string][] = [
  ['every', 'Every registered customer'], ['first_visit', 'First visit'], ['min_visits', 'From a number of visits'],
  ['every_nth_visit', 'Every Nth visit'], ['min_spend', 'Total spending reached'], ['selected_customers', 'Selected customers'],
];

export default function Discounts() {
  const app = useApp();
  const manage = app.can('discounts.manage');
  const visits = (v: Record<string, any>) => v.condition === 'min_visits' || v.condition === 'every_nth_visit';

  return (
    <>
      <CrudList<DiscountRule>
        title="Customer discounts" path="discount-rules" noun="discount rule" canCreate={manage} canUpdate={manage} canDelete={manage}
        defaults={{ active: true, type: 'percent', condition: 'every', priority: 0 }}
        toInitial={(r) => ({
          ...r, percentValue: r.type === 'percent' ? r.value : null, fixedValue: r.type === 'fixed' ? r.value : null,
          visitThreshold: r.condition === 'min_spend' ? null : r.threshold, spendThreshold: r.condition === 'min_spend' ? r.threshold : null,
          // The fallback keeps the choice intact if the server does not send names.
          customerIds: r.selectedCustomers ?? r.customerIds?.map((id) => ({ id, name: 'Customer', phone: '' })),
        })}
        toBody={({ percentValue, fixedValue, visitThreshold, spendThreshold, ...body }) => ({
          ...body, value: percentValue ?? fixedValue ?? 0, threshold: visitThreshold ?? spendThreshold ?? 0, customerIds: (body.customerIds ?? []).map((c: { id: string }) => c.id),
        })}
        columns={[
          { header: 'Rule', cell: (r) => <strong>{r.name}</strong> },
          { header: 'Discount', num: true, cell: (r) => (r.type === 'percent' ? `${r.value / 100}%` : app.money(r.value)) },
          { header: 'Applies to', cell: (r) => {
            const label = CONDITIONS.find(([k]) => k === r.condition)?.[1];
            if (r.condition === 'min_visits' || r.condition === 'every_nth_visit') return `${label} (${r.threshold})`;
            if (r.condition === 'min_spend') return `${label} (${app.money(r.threshold)})`;
            return label;
          } },
          { header: 'Minimum bill', num: true, cell: (r) => (r.minAmount ? app.money(r.minAmount) : '') },
          { header: 'Maximum discount', num: true, cell: (r) => (r.maxDiscount ? app.money(r.maxDiscount) : '') },
          { header: 'Priority', num: true, cell: (r) => r.priority },
          { header: 'Status', cell: (r) => <Badge tone={r.active ? 'ok' : 'plain'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
        ]}
        fields={[
          { key: 'name', label: 'Rule name (printed on receipts)', required: true, full: true },
          { key: 'type', label: 'Type', type: 'select', required: true, options: [['percent', 'Percentage'], ['fixed', 'Fixed amount']] },
          { key: 'percentValue', label: 'Percent off', type: 'percent', required: true, show: (v) => v.type === 'percent' },
          { key: 'fixedValue', label: `Amount off (${app.settings.currency})`, type: 'money', required: true, show: (v) => v.type === 'fixed' },
          { key: 'condition', label: 'Who gets it', type: 'select', required: true, options: CONDITIONS, full: true },
          { key: 'visitThreshold', label: 'Number of visits', type: 'number', required: true, show: visits },
          { key: 'spendThreshold', label: `Spending reached (${app.settings.currency})`, type: 'money', required: true, show: (v) => v.condition === 'min_spend' },
          ...(app.can('customers.view') ? [{ key: 'customerIds', label: 'Customers', type: 'customers' as const, show: (v: Record<string, any>) => v.condition === 'selected_customers' }] : []),
          { key: 'minAmount', label: 'Minimum bill', type: 'money' }, { key: 'maxDiscount', label: 'Maximum discount', type: 'money' },
          { key: 'startDate', label: 'Valid from', type: 'date' }, { key: 'endDate', label: 'Valid until', type: 'date' },
          { key: 'priority', label: 'Priority', type: 'number', hint: 'Only one rule applies per bill: highest priority, then biggest saving.' },
          { key: 'active', label: 'Active', type: 'checkbox' },
        ]} />
      <p className="hint mt-3">
        Customer discounts are currently worked out {app.settings.customerDiscountOrder === 'after_deal' ? 'after' : 'before'} deal discounts.
        {app.can('settings.manage') && ' You can change this in Settings.'}
      </p>
    </>
  );
}
