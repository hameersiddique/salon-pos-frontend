'use client';
import type { Branch } from '@/core/types';
import { useApp } from '@/lib/app';
import { CrudList } from '@/lib/crud';
import { Badge } from '@/lib/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Branches() {
  const app = useApp();
  const days = (list: number[]) => (list.length === 7 ? 'Every day' : [...list].sort().map((d) => DAYS[d].slice(0, 3)).join(', '));

  return (
    <>
      <CrudList<Branch> title="Branches" path="branches" noun="branch" canCreate canUpdate canDelete={false}
        defaults={{ active: true, workingDays: app.settings.workingDays, workStart: app.settings.workStart, workEnd: app.settings.workEnd }}
        columns={[
          { header: 'Branch', cell: (b) => <><strong>{b.name}</strong><div className="hint">{b.address}</div></> },
          { header: 'Phone', cell: (b) => b.phone },
          { header: 'Open', cell: (b) => <>{days(b.workingDays)}<div className="hint">{b.workStart}–{b.workEnd}</div></> },
          { header: 'Status', cell: (b) => <Badge tone={b.active ? 'ok' : 'plain'}>{b.active ? 'Open' : 'Closed'}</Badge> },
        ]}
        toInitial={(b) => ({ ...b, workingDays: (b.workingDays ?? []).map(String) })}
        toBody={({ workingDays, ...rest }) => ({ ...rest, workingDays: (workingDays as string[]).map(Number) })}
        // A new or renamed branch appears in the branch menu straight away.
        onSaved={async () => { await app.loadSession(); }}
        fields={[
          { key: 'name', label: 'Branch name', required: true, full: true, hint: 'Shown on receipts and the website, for example "Gulberg" or "DHA Phase 6".' },
          { key: 'address', label: 'Address', full: true },
          { key: 'phone', label: 'Phone (also for WhatsApp)' }, { key: 'email', label: 'Email', type: 'email' },
          { key: 'workingDays', label: 'Open on', type: 'multicheck', full: true, options: DAYS.map((d, i): [string, string] => [String(i), d]) },
          { key: 'workStart', label: 'Opening time', type: 'time', required: true }, { key: 'workEnd', label: 'Closing time', type: 'time', required: true },
          { key: 'mapUrl', label: 'Google Maps link', full: true, hint: 'Starts with https://. The website shows a "Directions" button.' },
          { key: 'active', label: 'Open for business', type: 'checkbox', full: true,
            hint: 'A closed branch takes no new sales and is hidden from the website. Its history stays.' },
        ]} />
      <p className="hint mt-3 max-w-2xl">
        Customers, services, deals, prices, discounts and loyalty stamps are shared by every branch. Sales, the cash drawer,
        expenses, stock, fingerprint devices and attendance are kept per branch. Choose the branch you are working at from the menu at the top.
      </p>
    </>
  );
}
