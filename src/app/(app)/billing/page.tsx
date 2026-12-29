'use client';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toMillis } from '@/core/money';
import type { Branch, CartItem, Customer, Deal, Quote, Service, Transaction } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { NeedsBranch } from '@/lib/branch';
import { canRedeem, isLoyaltyOn } from '@/core/loyalty';
import { StampCard } from '@/lib/loyalty';
import { ReceiptHeader, Totals } from '@/lib/receipt';
import { WhatsAppButton } from '@/lib/whatsapp';
import { Badge, Status, Tabs, useAction, useLoad } from '@/lib/ui';

type DealView = Deal & { original: number; price: number; available: boolean };
type Lookup = { phone: string; customer: Customer | null; transactions: Transaction[] };

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export default function Billing() {
  return <NeedsBranch what="A sale"><Sale /></NeedsBranch>;
}

function Sale() {
  const app = useApp();
  const { money } = app;
  // For the bill preview: this branch's own address and phone.
  const branches = useLoad(() => api<Branch[]>('branches'), []);
  const here = branches.data?.find((b) => b.id === app.branch);
  const catalog = useLoad(() => Promise.all([api<Service[]>('services'), api<DealView[]>('deals')]), []);
  // Choosing someone else needs its own permission; without it the sale is served by the person billing.
  const mayChoose = app.can('transactions.served_by');
  const people = useLoad(async () => (mayChoose ? (await api<{ staff: { id: string; name: string }[] }>('staff/options')).staff : []), [mayChoose]);
  // Who did the service: the person billing, unless someone else is picked. '' means the signed-in user.
  const ownStaffId = app.user?.staffId ?? '';
  const [servedBy, setServedBy] = useState(ownStaffId);

  const [phone, setPhone] = useState('');
  const [found, setFound] = useState<Lookup | null>(null);
  const [name, setName] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [tab, setTab] = useState<'deals' | 'services'>('deals');
  const [search, setSearch] = useState('');
  const [manualOn, setManualOn] = useState(false);
  const [manual, setManual] = useState({ type: 'fixed' as 'fixed' | 'percent', value: '', reason: '' });
  const [method, setMethod] = useState('');
  const [received, setReceived] = useState('');
  const [reference, setReference] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [useReward, setUseReward] = useState(false);
  const [requestKey, setRequestKey] = useState(newKey);
  const [done, setDone] = useState<Transaction | null>(null);
  const { busy, run } = useAction();

  const methods = app.settings.paymentMethods.filter((m) => m.active);
  const chosenMethod = method || methods[0]?.code || '';
  const customer = found?.customer ?? null;
  const program = app.settings.loyalty;
  const loyaltyOn = isLoyaltyOn(program);
  const rewardReady = !!customer && canRedeem(program, customer.stamps);
  const redeemLoyalty = useReward && rewardReady;
  // A reward is offered per customer; another customer starts without it.
  useEffect(() => { setUseReward(false); }, [customer?.id]);

  const manualDiscount = useMemo(() => {
    if (!manualOn || !manual.value) return null;
    const value = manual.type === 'fixed' ? toMillis(manual.value) : Math.round(Number(manual.value) * 100);
    return value > 0 ? { type: manual.type, value, reason: manual.reason } : null;
  }, [manualOn, manual]);

  // The bill is always calculated by the server; the screen only displays it.
  useEffect(() => {
    setQuote(null);
    setQuoteError('');
    if (!cart.length) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const result = await api<Quote>('billing/quote', {
          method: 'POST',
          body: {
            customerId: customer?.id ?? null, items: cart,
            manualDiscount: manualDiscount && { ...manualDiscount, reason: manualDiscount.reason || 'pending' },
            redeemLoyalty,
          },
        });
        if (!stale) setQuote(result);
      } catch (error) {
        if (!stale) setQuoteError((error as Error).message);
      }
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [cart, customer?.id, manualDiscount?.type, manualDiscount?.value, redeemLoyalty]);

  // A changed bill is a new request; retrying the same bill reuses the key so it cannot be charged twice.
  useEffect(() => { setRequestKey(newKey()); }, [cart, customer?.id, manualDiscount, chosenMethod, servedBy, redeemLoyalty]);

  const lookup = () => run(async () => {
    setFound(await api<Lookup>('customers/lookup', { query: { phone } }));
    setName('');
  });
  const register = () => run(async () => {
    const created = await api<Customer>('customers', { method: 'POST', body: { name, phone: found!.phone } });
    setFound({ phone: created.phone, customer: created, transactions: [] });
  }, 'Customer registered');

  const add = (type: CartItem['type'], id: string) => setCart((list) => {
    const existing = list.find((i) => i.type === type && i.id === id);
    if (existing) return list.map((i) => (i === existing ? { ...i, quantity: Math.min(99, i.quantity + 1) } : i));
    return [...list, { type, id, quantity: 1 }];
  });
  const step = (index: number, by: number) => setCart((list) =>
    list.map((item, i) => (i === index ? { ...item, quantity: item.quantity + by } : item)).filter((i) => i.quantity > 0 && i.quantity < 100));

  const reset = () => {
    setPhone(''); setFound(null); setName(''); setCart([]); setManualOn(false);
    setManual({ type: 'fixed', value: '', reason: '' }); setReceived(''); setReference(''); setDone(null); setRequestKey(newKey());
    setServedBy(ownStaffId); setUseReward(false);
  };

  const receivedMillis = received ? toMillis(received) : quote?.total ?? 0;
  const short = !!quote && chosenMethod === 'cash' && !(receivedMillis >= quote.total);
  const complete = () => run(async () => {
    const tx = await api<Transaction>('transactions', {
      method: 'POST',
      body: {
        customerId: customer!.id, items: cart, manualDiscount, paymentMethod: chosenMethod,
        amountReceived: chosenMethod === 'cash' ? receivedMillis : quote!.total,
        reference, idempotencyKey: requestKey, expectedTotal: quote!.total, redeemLoyalty,
        ...(mayChoose ? { servedByStaffId: servedBy || null } : {}),
      },
    });
    setDone(tx);
    void app.refreshNotifications();
  }, 'Sale completed');

  if (done) {
    return (
      <div className="panel mx-auto mt-6 max-w-md p-6 text-center">
        <h1>{money(done.total)} received</h1>
        <p className="mt-1 text-muted">{done.receiptNo} for {done.customerName}{done.change > 0 && `. Give ${money(done.change)} change.`}</p>
        {done.loyalty && (done.loyalty.earned || done.loyalty.used > 0) && (
          <div className="mt-3 flex flex-col items-center gap-1">
            <StampCard stamps={done.loyalty.stamps} required={done.loyalty.required} size="sm" />
            <span className="hint">
              {done.loyalty.used > 0 ? `Free ${done.loyaltyRewardName} given. The card starts again.` : `Stamp added: ${done.loyalty.stamps} of ${done.loyalty.required}.`}
              {done.loyalty.stamps >= done.loyalty.required && ' Next visit is a free reward.'}
            </span>
          </div>
        )}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {app.can('receipts.print') && <WhatsAppButton tx={done} onSent={(sentCount) => setDone({ ...done, sentCount })} />}
          {app.can('receipts.print') && <Link className="btn" href={`/receipt/${done.id}`}>Print</Link>}
          <button className="btn" onClick={reset}>New sale</button>
        </div>
      </div>
    );
  }

  const [services = [], deals = []] = catalog.data ?? [];
  const staffOptions = people.data ?? [];
  const servedByName = servedBy ? staffOptions.find((s) => s.id === servedBy)?.name ?? app.user!.name : app.user!.name;
  const match = (text: string) => text.toLowerCase().includes(search.toLowerCase());
  const items = tab === 'deals'
    ? deals.filter((d) => d.available && match(d.name)).map((d) => ({ id: d.id, type: 'deal' as const, name: d.name, price: d.price, was: d.original,
      note: d.items.map((i) => services.find((s) => s.id === i.serviceId)?.name).join(', ') }))
    : services.filter((s) => s.active && match(s.name)).map((s) => ({ id: s.id, type: 'service' as const, name: s.name, price: s.price, was: s.price,
      note: s.durationMin ? `${s.durationMin} min` : '' }));

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <h1 className="sr-only">New sale</h1>
      <div className="space-y-4">
        <section className="panel p-4">
          <label className="label" htmlFor="phone">Customer contact number</label>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void lookup(); }}>
            <input id="phone" className="input max-w-xs !text-lg" inputMode="tel" autoFocus autoComplete="off" placeholder="8-digit mobile"
              value={phone} onChange={(e) => { setPhone(e.target.value); setFound(null); }} />
            <button className="btn btn-primary" disabled={busy || !phone.trim()}><Search size={16} /> Find</button>
          </form>

          {customer && (
            <div className="mt-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold">{customer.name}</span>
                <Badge tone={customer.status === 'active' ? 'ok' : 'danger'}>{customer.status === 'active' ? 'Registered' : customer.status}</Badge>
                <span className="hint">{customer.phone}</span>
              </div>
              <div className="hint mt-1">
                {customer.totalVisits} visits, {money(customer.totalSpent)} spent
                {customer.lastVisitAt && `, last visit ${app.date(customer.lastVisitAt)}`}
              </div>
              {loyaltyOn && (
                <div className={`mt-2 rounded-md p-2 ${rewardReady ? 'border border-petrol bg-mint' : 'bg-porcelain'}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="label !mb-0">Stamps</span>
                    <StampCard stamps={customer.stamps} required={program.stampsRequired} size="sm" />
                  </div>
                  {rewardReady && (
                    <label className="mt-2 flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={useReward} onChange={(e) => {
                        setUseReward(e.target.checked);
                        const reward = program.rewardServiceId!;
                        if (e.target.checked && !cart.some((i) => i.type === 'service' && i.id === reward)) add('service', reward);
                      }} />
                      Give a free {services.find((x) => x.id === program.rewardServiceId)?.name ?? 'reward'} now (uses {program.stampsRequired} stamps)
                    </label>
                  )}
                </div>
              )}
              {found!.transactions.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold text-petrol">Previous visits</summary>
                  <ul className="mt-1 max-h-48 overflow-y-auto">
                    {found!.transactions.map((t) => (
                      <li key={t.id} className="flex justify-between gap-3 border-b border-line py-1 last:border-0">
                        <span>{app.date(t.createdAt)}: {t.lines.map((l) => l.name).join(', ')}{t.status !== 'completed' && ` (${t.status.replace('_', ' ')})`}</span>
                        <span className="whitespace-nowrap tabular-nums">{money(t.total)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {found && !customer && (
            <form className="mt-3 rounded-md bg-porcelain p-3" onSubmit={(e) => { e.preventDefault(); void register(); }}>
              {app.can('customers.create') ? (
                <>
                  <p className="mb-2 font-semibold">{found.phone} is not registered. Add the customer to continue.</p>
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Customer name" className="input max-w-xs" placeholder="Customer name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
                    <button className="btn btn-primary" disabled={busy}>Register and continue</button>
                  </div>
                </>
              ) : <p>{found.phone} is not registered, and you do not have permission to register customers.</p>}
            </form>
          )}
        </section>

        <section className="panel p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Tabs value={tab} onChange={setTab} items={[['deals', 'Deals'], ['services', 'Services']]} />
            <input aria-label="Search services and deals" className="input !w-48" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Status loading={catalog.loading} error={catalog.error} empty={!items.length && `No ${tab} available.`}>
            <div className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3">
              {items.map((item) => (
                <button key={item.id} onClick={() => add(item.type, item.id)} className="rounded-md border border-line p-3 text-left hover:border-petrol hover:bg-porcelain">
                  <span className="block font-bold">{item.name}</span>
                  <span className="hint block min-h-5">{item.note}</span>
                  <span className="mt-1 block font-bold tabular-nums">
                    {money(item.price)} {item.was > item.price && <s className="ml-1 font-medium text-muted">{money(item.was)}</s>}
                  </span>
                </button>
              ))}
            </div>
          </Status>
        </section>
      </div>

      <aside className="xl:sticky xl:top-4" aria-label="Current bill">
        <div className="receipt-paper mx-auto max-w-sm">
          <div className="receipt rounded-t-md p-4">
            <ReceiptHeader settings={app.settings} branch={here} />
            <div className="my-2 border-t border-dashed border-[#999]" />
            <div>{app.dateTime(new Date().toISOString())}</div>
            <div>Customer: {customer ? `${customer.name} (registered)` : 'not selected'}</div>
            {customer && <div>{customer.phone}</div>}
            <div>Served by: {servedByName}</div>
            {servedByName !== app.user!.name && <div>Billed by: {app.user!.name}</div>}
            <div className="my-2 border-t border-dashed border-[#999]" />

            {cart.length === 0 && <p className="py-6 text-center text-[#666]">Add a deal or service to start the bill.</p>}
            {cart.map((item, index) => {
              const source = item.type === 'deal' ? deals.find((d) => d.id === item.id) : services.find((s) => s.id === item.id);
              const line = quote?.lines[index];
              return (
                <div key={`${item.type}-${item.id}`} className="mb-2">
                  <div className="flex justify-between gap-2"><span className="font-bold">{source?.name}</span><span className="tabular-nums">{line ? money(line.original) : '…'}</span></div>
                  <div className="flex items-center gap-2">
                    <button aria-label={`Less ${source?.name}`} className="btn btn-sm !px-1" onClick={() => step(index, -1)}><Minus size={12} /></button>
                    <span>{item.quantity}</span>
                    <button aria-label={`More ${source?.name}`} className="btn btn-sm !px-1" onClick={() => step(index, 1)}><Plus size={12} /></button>
                    <button aria-label={`Remove ${source?.name}`} className="btn btn-sm !px-1" onClick={() => step(index, -item.quantity)}><Trash2 size={12} /></button>
                    {!!line?.dealDiscount && <span className="ml-auto">deal saves {money(line.dealDiscount)}</span>}
                  </div>
                </div>
              );
            })}

            {quote && (<><div className="my-2 border-t border-dashed border-[#999]" /><Totals bill={quote} /></>)}
            {quoteError && <p role="alert" className="mt-2 text-danger">{quoteError}</p>}
          </div>
        </div>

        {cart.length > 0 && (
          <div className="panel mx-auto mt-4 max-w-sm space-y-3 p-4">
            {app.can('discounts.override') && (manualOn ? (
              <fieldset className="space-y-2">
                <legend className="label">Manual discount</legend>
                <div className="flex gap-2">
                  <select aria-label="Discount type" className="input !w-28" value={manual.type} onChange={(e) => setManual({ ...manual, type: e.target.value as 'fixed' })}>
                    <option value="fixed">{app.settings.currency}</option>
                    <option value="percent">Percent</option>
                  </select>
                  <input aria-label="Discount value" className="input" inputMode="decimal" value={manual.value} onChange={(e) => setManual({ ...manual, value: e.target.value })} />
                  <button className="btn" onClick={() => { setManualOn(false); setManual({ type: 'fixed', value: '', reason: '' }); }}>Remove</button>
                </div>
                <input aria-label="Reason for discount" className="input" placeholder="Reason (required)" value={manual.reason} onChange={(e) => setManual({ ...manual, reason: e.target.value })} />
              </fieldset>
            ) : <button className="font-semibold text-petrol underline" onClick={() => setManualOn(true)}>Add a manual discount</button>)}

            <div>
              <label className="label" htmlFor="served-by">Served by</label>
              {mayChoose ? (
                <select id="served-by" className="input" value={servedBy} onChange={(e) => setServedBy(e.target.value)}>
                  {/* Someone without a staff profile (such as the administrator) is listed by name. */}
                  {!ownStaffId && <option value="">{app.user!.name} (me)</option>}
                  {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.id === ownStaffId ? ' (me)' : ''}</option>)}
                </select>
              ) : (
                <>
                  <input id="served-by" className="input" value={`${app.user!.name} (me)`} disabled />
                  <div className="hint mt-1">You do not have permission to choose someone else.</div>
                </>
              )}
              {people.error && <div className="hint mt-1 text-danger">{people.error}</div>}
            </div>

            <fieldset>
              <legend className="label">Payment method</legend>
              <div className="flex flex-wrap gap-2">
                {methods.map((m) => (
                  <button key={m.code} type="button" aria-pressed={chosenMethod === m.code} className={`btn ${chosenMethod === m.code ? 'btn-primary' : ''}`} onClick={() => setMethod(m.code)}>{m.name}</button>
                ))}
              </div>
            </fieldset>
            {chosenMethod === 'cash' ? (
              <div>
                <label className="label" htmlFor="received">Cash received</label>
                <input id="received" className="input" inputMode="decimal" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="Exact amount" />
                {quote && received && !short && <div className="mt-1 font-bold">Change: {money(receivedMillis - quote.total)}</div>}
                {short && <div className="mt-1 text-danger">Less than the total.</div>}
              </div>
            ) : (
              <div>
                <label className="label" htmlFor="reference">Payment reference (optional)</label>
                <input id="reference" className="input" value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
            )}
            <button className="btn btn-primary w-full !py-3 !text-base" onClick={complete}
              disabled={busy || !quote || !customer || customer.status === 'blocked' || short || (!!manualDiscount && !manual.reason.trim())}>
              {quote ? `Complete sale: ${money(quote.total)}` : 'Calculating…'}
            </button>
            {!customer && <p className="hint text-center">Find or register the customer to complete the sale.</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
