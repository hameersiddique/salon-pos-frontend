'use client';
import { useMemo, useState } from 'react';
import { fromMillis, toMillis } from '@/core/money';
import type { CashClosing, CashDrawer } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { NeedsBranch, useManyBranches } from '@/lib/branch';
import { Badge, FilterBar, Modal, PageHeader, Status, Table, useAction, useLoad, useRange } from '@/lib/ui';

/** Notes and coins in use, in whole currency units. Other currencies count the total only. */
const DENOMINATIONS: Record<string, number[]> = {
  PKR: [5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1],
};

type Shown = Partial<CashClosing> & Pick<CashClosing, 'id' | 'closedAt' | 'counted' | 'takenOut' | 'kept'>;

const isMoney = (v: string) => /^\d+(\.\d{1,3})?$/.test(v.trim());

export default function Cash() {
  const app = useApp();
  const mayView = app.can('cash.view');
  const mayClose = app.can('cash.close');
  const many = useManyBranches();
  // The drawer belongs to one branch; with "All branches" only the history is shown.
  const oneBranch = !!app.currentBranch;
  const drawer = useLoad(() => (oneBranch ? api<CashDrawer>('cash/drawer') : Promise.resolve(null)), [oneBranch]);
  const [filters, setFilters] = useRange('this_month');
  const { preset, ...query } = filters;
  const history = useLoad(() => (mayView ? api<CashClosing[]>('cash/closings', { query }) : Promise.resolve([])), [mayView, JSON.stringify(query)]);
  const [result, setResult] = useState<Shown | null>(null);
  const [open, setOpen] = useState<CashClosing | null>(null);
  const reload = () => { void drawer.reload(); void history.reload(); };

  return (
    <>
      <PageHeader title={many && app.currentBranch ? `Cash drawer, ${app.currentBranch.name}` : 'Cash drawer'} />
      {!oneBranch && <NeedsBranch what="The cash count"><></></NeedsBranch>}
      <Status error={drawer.error} loading={oneBranch && !drawer.data && drawer.loading}>
        {drawer.data && (
          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            {mayView && drawer.data.figures ? <Expected drawer={drawer.data} /> : (
              <div className="panel p-4">
                <h2>Since {drawer.data.needsOpeningFloat ? 'the start of today' : `the last closing, ${app.dateTime(drawer.data.from)}`}</h2>
                <p className="mt-2 text-muted">Count every note and coin in the drawer. You will not see what it should hold; the manager checks the count.</p>
              </div>
            )}
            {mayClose && (
              <CloseForm key={drawer.data.previousId ?? 'first'} drawer={drawer.data}
                onClosed={(c) => { setResult(c); reload(); }} />
            )}
          </div>
        )}
      </Status>

      {mayView && (
        <section className="mt-8">
          <h2 className="mb-3">Past closings</h2>
          <FilterBar filters={filters} set={setFilters} />
          <div className="panel">
            <Status error={history.error} loading={!history.data && history.loading}>
              <Table rows={history.data ?? []} empty="No closings in this period." onRow={setOpen} columns={[
                { header: 'Closed', cell: (c) => app.dateTime(c.closedAt) },
                ...(many ? [{ header: 'Branch', cell: (c: CashClosing) => c.branchName }] : []),
                { header: 'By', cell: (c) => c.closedByName },
                { header: 'Expected', num: true, cell: (c) => app.money(c.expected) },
                { header: 'Counted', num: true, cell: (c) => app.money(c.counted) },
                { header: 'Difference', num: true, cell: (c) => (c.voided ? <Badge>Voided</Badge> : (
                  <span className="inline-flex items-center gap-1"><Difference value={c.difference} />{c.editCount > 0 && <Badge>Corrected</Badge>}</span>
                )) },
                { header: 'Taken out', num: true, cell: (c) => app.money(c.takenOut) },
                { header: 'Left in drawer', num: true, cell: (c) => app.money(c.kept) },
              ]} />
            </Status>
          </div>
        </section>
      )}

      {result && <ResultModal closing={result} onClose={() => setResult(null)} />}
      {open && (
        <Detail closing={open} latest={(history.data ?? []).find((c) => !c.voided && c.branchId === open.branchId)?.id === open.id}
          onClose={() => setOpen(null)} onVoided={() => { setOpen(null); reload(); }} onEdited={reload} />
      )}
    </>
  );
}

function Difference({ value }: { value: number }) {
  const app = useApp();
  if (value === 0) return <Badge tone="ok">Balanced</Badge>;
  return <Badge tone={value < 0 ? 'danger' : 'warn'}>{value < 0 ? 'Short' : 'Over'} {app.money(Math.abs(value))}</Badge>;
}

function Breakdown({ f }: { f: Pick<CashClosing, 'openingFloat' | 'cashSales' | 'cashRefunds' | 'cashCancelled' | 'cashExpenses' | 'expected'> }) {
  const app = useApp();
  const row = (label: string, value: number, sign = '') => (
    <div className="flex justify-between gap-4 py-1"><span>{label}</span><span className="tabular-nums">{sign}{app.money(value)}</span></div>
  );
  return (
    <div>
      {row('In the drawer at the start', f.openingFloat)}
      {row('Cash sales', f.cashSales, '+ ')}
      {f.cashRefunds > 0 && row('Cash refunds', f.cashRefunds, '− ')}
      {f.cashCancelled > 0 && row('Cancelled cash sales', f.cashCancelled, '− ')}
      {f.cashExpenses > 0 && row('Expenses paid from the drawer', f.cashExpenses, '− ')}
      <div className="mt-1 flex justify-between gap-4 border-t border-line pt-2 font-extrabold">
        <span>Should be in the drawer</span><span className="tabular-nums">{app.money(f.expected)}</span>
      </div>
    </div>
  );
}

function Expected({ drawer }: { drawer: CashDrawer }) {
  const app = useApp();
  const f = drawer.figures!;
  return (
    <div className="panel p-4">
      <h2>Since {drawer.needsOpeningFloat ? 'the start of today' : `the last closing, ${app.dateTime(drawer.from)}`}</h2>
      <p className="hint mb-3">{f.salesCount} {f.salesCount === 1 ? 'sale' : 'sales'}. Updates when you reload the page.</p>
      {drawer.needsOpeningFloat && <p className="mb-2 text-muted">This is the first closing, so the starting cash is what you enter in the form.</p>}
      <Breakdown f={f} />
      {f.otherMethods.length > 0 && (
        <div className="mt-4 text-muted">
          <div className="label">Not in the drawer</div>
          {f.otherMethods.map((o) => (
            <div key={o.method} className="flex justify-between gap-4 py-0.5"><span>{o.name}</span><span className="tabular-nums">{app.money(o.amount)}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}

function CloseForm({ drawer, onClosed }: { drawer: CashDrawer; onClosed: (c: Shown) => void }) {
  const app = useApp();
  const { busy, run } = useAction();
  const notes = DENOMINATIONS[app.settings.currency] ?? [];
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [total, setTotal] = useState('');
  const [opening, setOpening] = useState('');
  const [keep, setKeep] = useState(() => (drawer.figures && !drawer.needsOpeningFloat ? fromMillis(drawer.figures.openingFloat, app.settings.precision) : ''));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const unit = 1000; // millis in one currency unit
  const fromNotes = useMemo(() => notes.reduce((sum, n) => sum + n * unit * (Number(counts[n]) || 0), 0), [counts, notes]);
  const usingNotes = notes.length > 0 && Object.values(counts).some((v) => Number(v) > 0);
  const counted = usingNotes ? fromNotes : isMoney(total) ? toMillis(total) : null;
  const kept = isMoney(keep) ? toMillis(keep) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (counted === null) return setError('Count the cash first.');
    if (drawer.needsOpeningFloat && !isMoney(opening)) return setError('Enter the cash that was in the drawer at the start.');
    if (kept === null) return setError('Enter how much cash stays in the drawer for tomorrow (0 if none).');
    if (kept > counted) return setError('You cannot leave more cash than you counted.');
    if (!confirm(`Close the drawer with ${app.money(counted)} counted, taking out ${app.money(counted - kept)}? A closing cannot be edited.`)) return;
    const denominations = usingNotes
      ? Object.fromEntries(notes.filter((n) => Number(counts[n]) > 0).map((n) => [String(n * unit), Number(counts[n])])) : undefined;
    await run(async () => {
      const closing = await api<Shown>('cash/closings', { method: 'POST', body: {
        previousId: drawer.previousId, counted, takenOut: counted - kept, denominations, note,
        ...(drawer.needsOpeningFloat ? { openingFloat: toMillis(opening) } : {}),
      } });
      onClosed(closing);
    }, 'Drawer closed');
  };

  return (
    <form className="panel p-4" onSubmit={submit}>
      <h2 className="mb-3">Count and close</h2>
      {drawer.needsOpeningFloat && (
        <div className="mb-4">
          <label className="label" htmlFor="opening">Cash in the drawer at the start ({app.settings.currency})</label>
          <input id="opening" className="input" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} required />
          <div className="hint mt-1">Only asked once. From then on, it is the cash left at the previous closing.</div>
        </div>
      )}

      {notes.length > 0 && (
        <fieldset className="mb-4">
          <legend className="label">Notes and coins (how many of each)</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {notes.map((n) => (
              <label key={n} className="block">
                <span className="hint">{n.toLocaleString('en-US')}</span>
                <input className="input" type="number" min={0} step={1} inputMode="numeric" value={counts[n] ?? ''}
                  onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value }))} aria-label={`${n} ${app.settings.currency}: how many`} />
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {usingNotes ? (
        <p className="mb-4 text-lg font-extrabold">Counted: {app.money(fromNotes)}</p>
      ) : (
        <div className="mb-4">
          <label className="label" htmlFor="total">{notes.length ? 'Or enter the total counted' : 'Total counted'} ({app.settings.currency})</label>
          <input id="total" className="input" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} />
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="keep">Leave in the drawer for tomorrow</label>
          <input id="keep" className="input" inputMode="decimal" value={keep} onChange={(e) => setKeep(e.target.value)} required />
          <div className="hint mt-1">Change for the next day. The rest is taken out.</div>
        </div>
        <div>
          <span className="label">Taken out (to the owner or the bank)</span>
          <p className="py-2 text-lg font-extrabold">{counted !== null && kept !== null && kept <= counted ? app.money(counted - kept) : '—'}</p>
        </div>
      </div>

      <label className="label" htmlFor="note">Note (optional)</label>
      <textarea id="note" className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
        placeholder="For example: Rs 500 paid to the plumber, no receipt" />

      {error && <div role="alert" className="mt-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">{error}</div>}
      <div className="mt-4 flex justify-end">
        <button className="btn btn-primary" disabled={busy}>Close the drawer</button>
      </div>
    </form>
  );
}

function ResultModal({ closing, onClose }: { closing: Shown; onClose: () => void }) {
  const app = useApp();
  return (
    <Modal title="Drawer closed" onClose={onClose}>
      {closing.difference !== undefined && closing.expected !== undefined ? (
        <div className="space-y-2">
          <div className="flex justify-between"><span>Should have been</span><strong>{app.money(closing.expected)}</strong></div>
          <div className="flex justify-between"><span>Counted</span><strong>{app.money(closing.counted)}</strong></div>
          <div className="flex justify-between"><span>Difference</span><Difference value={closing.difference} /></div>
        </div>
      ) : (
        <p>Counted {app.money(closing.counted)}. The manager will check it against the day&apos;s sales.</p>
      )}
      <div className="mt-4 rounded-md bg-porcelain p-3">
        <div className="flex justify-between"><span>Take out</span><strong>{app.money(closing.takenOut)}</strong></div>
        <div className="flex justify-between"><span>Leave in the drawer</span><strong>{app.money(closing.kept)}</strong></div>
      </div>
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" onClick={onClose}>Done</button></div>
    </Modal>
  );
}

function Detail({ closing: listed, latest, onClose, onVoided, onEdited }: {
  closing: CashClosing; latest: boolean; onClose: () => void; onVoided: () => void; onEdited: () => void;
}) {
  const app = useApp();
  const { busy, run } = useAction();
  const full = useLoad(() => api<CashClosing>(`cash/closings/${listed.id}`), [listed.id]);
  const [editing, setEditing] = useState(false);
  const c = full.data ?? listed;
  const notes = Object.entries(c.denominations).sort((a, b) => Number(b[0]) - Number(a[0]));
  if (editing) {
    return <EditCount closing={c} latest={latest} onClose={() => setEditing(false)}
      onSaved={() => { setEditing(false); void full.reload(); onEdited(); }} />;
  }
  return (
    <Modal title={`Closing of ${app.dateTime(c.closedAt)}`} onClose={onClose}>
      <p className="hint mb-3">{(app.user?.branches.length ?? 0) > 1 && <strong>{c.branchName}. </strong>}From {app.dateTime(c.from)}, {c.salesCount} {c.salesCount === 1 ? 'sale' : 'sales'}. Counted by {c.closedByName}.</p>
      {c.voided && (
        <div role="status" className="mb-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">
          Voided by {c.voidedByName}: {c.voidReason}. It no longer counts.
        </div>
      )}
      <Breakdown f={c} />
      <div className="mt-3 space-y-1">
        <div className="flex justify-between"><span>Counted</span><strong>{app.money(c.counted)}</strong></div>
        <div className="flex justify-between"><span>Difference</span><Difference value={c.difference} /></div>
        <div className="flex justify-between"><span>Taken out</span><span>{app.money(c.takenOut)}</span></div>
        <div className="flex justify-between"><span>Left in the drawer</span><span>{app.money(c.kept)}</span></div>
      </div>
      {notes.length > 0 && (
        <div className="mt-4">
          <div className="label">Notes and coins</div>
          <div className="grid grid-cols-2 gap-x-6 text-sm sm:grid-cols-3">
            {notes.map(([value, n]) => <div key={value}>{n} × {Number(fromMillis(Number(value), 0)).toLocaleString('en-US')}</div>)}
          </div>
        </div>
      )}
      {c.otherMethods.length > 0 && (
        <div className="mt-4 text-muted">
          <div className="label">Not in the drawer</div>
          {c.otherMethods.map((o) => <div key={o.method} className="flex justify-between"><span>{o.name}</span><span>{app.money(o.amount)}</span></div>)}
        </div>
      )}
      {c.note && <p className="mt-4"><span className="label">Note</span>{c.note}</p>}
      {(c.edits?.length ?? 0) > 0 && (
        <div className="mt-4">
          <div className="label">Corrections</div>
          <ul className="space-y-2 text-sm">
            {c.edits!.map((e) => (
              <li key={e.at} className="rounded-md bg-porcelain px-3 py-2">
                <strong>{app.dateTime(e.at)}, {e.byName}:</strong> {e.reason}
                <div className="hint">
                  Counted {app.money(e.before.counted)} → {app.money(e.after.counted)}
                  {e.before.takenOut !== e.after.takenOut && <>; taken out {app.money(e.before.takenOut)} → {app.money(e.after.takenOut)}</>}
                  {e.before.kept !== e.after.kept && <>; left {app.money(e.before.kept)} → {app.money(e.after.kept)}</>}
                  {e.before.note !== e.after.note && <>; note changed</>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        {!c.voided && app.user?.isSuperAdmin && <button className="btn" onClick={() => setEditing(true)}>Correct the count</button>}
        {latest && !c.voided && app.can('cash.void') && (
          <button className="btn btn-danger" disabled={busy} onClick={async () => {
            const reason = prompt('Why void this closing? The drawer can then be counted again.')?.trim();
            if (reason && await run(() => api(`cash/closings/${c.id}/void`, { method: 'POST', body: { reason } }), 'Closing voided')) onVoided();
          }}>Void closing</button>
        )}
        <button className="btn" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}

/** Super admins only: correct what was counted. What the drawer should have held stays as worked out. */
function EditCount({ closing: c, latest, onClose, onSaved }: { closing: CashClosing; latest: boolean; onClose: () => void; onSaved: () => void }) {
  const app = useApp();
  const { busy, run } = useAction();
  const p = app.settings.precision;
  const [counted, setCounted] = useState(fromMillis(c.counted, p));
  const [keep, setKeep] = useState(fromMillis(c.kept, p));
  const [note, setNote] = useState(c.note);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const countedM = isMoney(counted) ? toMillis(counted) : null;
  const keptM = latest ? (isMoney(keep) ? toMillis(keep) : null) : c.kept;

  return (
    <Modal title="Correct the count" onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        if (countedM === null || keptM === null) return setError('Enter the amounts.');
        if (keptM > countedM) return setError('The cash left cannot be more than the cash counted.');
        if (!reason.trim()) return setError('Give a reason for the correction.');
        await run(async () => {
          await api(`cash/closings/${c.id}`, { method: 'PATCH', body: { counted: countedM, takenOut: countedM - keptM, note, reason } });
          onSaved();
        }, 'Closing corrected');
      }}>
        <p className="hint mb-3">Should have been {app.money(c.expected)}. That is worked out from the sales and cannot change.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="e-counted">Counted ({app.settings.currency})</label>
            <input id="e-counted" className="input" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="e-keep">Left in the drawer</label>
            <input id="e-keep" className="input" inputMode="decimal" value={latest ? keep : fromMillis(c.kept, p)} disabled={!latest}
              onChange={(e) => setKeep(e.target.value)} required />
            {!latest && <div className="hint mt-1">The next closing started from this cash, so it stays. The amount taken out changes instead.</div>}
          </div>
        </div>
        <p className="mt-2">
          Taken out: <strong>{countedM !== null && keptM !== null && keptM <= countedM ? app.money(countedM - keptM) : '—'}</strong>
          {countedM !== null && <> · Difference: <Difference value={countedM - c.expected} /></>}
        </p>
        {countedM !== c.counted && Object.keys(c.denominations).length > 0 && (
          <p className="hint mt-1">The notes and coins breakdown is removed, since it no longer matches.</p>
        )}
        <label className="label mt-3" htmlFor="e-note">Note</label>
        <textarea id="e-note" className="input" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        <label className="label mt-3" htmlFor="e-reason">Reason for the correction</label>
        <input id="e-reason" className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} required />
        <p className="hint mt-1">Kept with the closing, with the old and new amounts. Managers are notified.</p>
        {error && <div role="alert" className="mt-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save correction</button>
        </div>
      </form>
    </Modal>
  );
}
