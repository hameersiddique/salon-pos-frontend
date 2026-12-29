'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { describeLoyalty } from '@/core/loyalty';
import type { LoyaltyProgram, Service } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { StampCard } from '@/lib/loyalty';
import { PageHeader, Status, Table, useAction, useLoad } from '@/lib/ui';

type Ready = { id: string; name: string; phone: string; stamps: number; lastVisitAt: string | null };
type Overview = { program: LoyaltyProgram; collecting: number; readyCount: number; ready: Ready[] };

export default function Loyalty() {
  const app = useApp();
  const data = useLoad(() => Promise.all([api<Overview>('loyalty'), api<Service[]>('services')]), []);
  const [form, setForm] = useState<LoyaltyProgram | null>(null);
  const { busy, run } = useAction();
  const [overview, services = []] = data.data ?? [];
  const active = services.filter((s) => s.active);
  useEffect(() => { if (overview && !form) setForm(overview.program); }, [overview, form]);

  const reward = active.find((s) => s.id === form?.rewardServiceId);
  const save = () => run(async () => {
    await api('loyalty', { method: 'PATCH', body: form });
    await Promise.all([app.reloadSettings(), data.reload()]);
  }, 'Stamp card saved');

  return (
    <>
      <PageHeader title="Loyalty stamps" />
      <Status error={data.error} loading={!data.data && data.loading}>
        {form && overview && (
          <div className="grid gap-4 lg:grid-cols-2">
            <form className="panel space-y-4 p-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
              <h2>The stamp card</h2>
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                Give customers stamps
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="need">Stamps needed for the reward</label>
                  <input id="need" className="input" type="number" min={1} max={100} required value={form.stampsRequired}
                    onChange={(e) => setForm({ ...form, stampsRequired: Number(e.target.value) })} />
                  <div className="hint mt-1">9 means the 10th visit is free.</div>
                </div>
                <div>
                  <label className="label" htmlFor="reward">Service given free</label>
                  <select id="reward" className="input" required={form.enabled} value={form.rewardServiceId ?? ''}
                    onChange={(e) => setForm({ ...form, rewardServiceId: e.target.value || null })}>
                    <option value="">Choose…</option>
                    {active.map((s) => <option key={s.id} value={s.id}>{s.name} ({app.money(s.price)})</option>)}
                  </select>
                </div>
              </div>

              <fieldset>
                <legend className="label">Visits that earn a stamp</legend>
                <p className="hint mb-2">
                  A customer gets one stamp per visit, however many services they have. Leave all of these unticked to give a stamp
                  on every visit. Tick services to give a stamp only when the visit includes one of them; a deal counts if it
                  contains a ticked service.
                </p>
                <div className="max-h-52 overflow-y-auto rounded-md border border-line p-2">
                  {active.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 py-0.5">
                      <input type="checkbox" checked={form.qualifyingServiceIds.includes(s.id)}
                        onChange={(e) => setForm({ ...form, qualifyingServiceIds: e.target.checked
                          ? [...form.qualifyingServiceIds, s.id] : form.qualifyingServiceIds.filter((x) => x !== s.id) })} /> {s.name}
                    </label>
                  ))}
                </div>
              </fieldset>

              {reward && (
                <div className="rounded-md bg-mint p-3">
                  <div className="font-bold">{describeLoyalty(form, reward.name)}</div>
                  <div className="mt-2"><StampCard stamps={Math.min(3, form.stampsRequired)} required={form.stampsRequired} size="sm" /></div>
                  <p className="hint mt-2">
                    Shown on receipts and the salon website. At billing, a customer with a full card can have one {reward.name} free;
                    that visit does not earn a stamp. Cancelling a sale gives back or takes back its stamps; refunds do not.
                  </p>
                </div>
              )}
              <div className="flex justify-end"><button className="btn btn-primary" disabled={busy}>Save</button></div>
            </form>

            <section className="panel p-4">
              <h2>Customers</h2>
              <p className="mt-1 text-muted">{overview.collecting} collecting stamps · {overview.readyCount} with a free reward ready</p>
              <div className="mt-3">
                <Table rows={overview.ready} empty="Nobody has a full card yet." columns={[
                  { header: 'Customer', cell: (c) => <Link className="font-bold text-petrol hover:underline" href={`/customers/${c.id}`}>{c.name}</Link> },
                  { header: 'Contact', cell: (c) => c.phone },
                  { header: 'Stamps', num: true, cell: (c) => c.stamps },
                  { header: 'Last visit', cell: (c) => (c.lastVisitAt ? app.date(c.lastVisitAt) : '') },
                ]} />
              </div>
            </section>
          </div>
        )}
      </Status>
    </>
  );
}
