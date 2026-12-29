'use client';
import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fromMillis, toMillis } from '@/core/money';
import { presetRange, type RangePreset } from '@/core/util';
import { api } from './api';
import { useApp } from './app';

/** Fetch data and keep track of loading and errors. Call reload() after a change. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: '', loading: true });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    const run = ++latest.current;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fn();
      if (run === latest.current) setState({ data, error: '', loading: false });
    } catch (error) {
      if (run === latest.current) setState({ data: null, error: (error as Error).message, loading: false });
    }
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void reload(); }, [reload]);
  return { ...state, reload };
}

/** Run an action, showing its outcome as a toast. Returns true on success. */
export function useAction() {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      return true;
    } catch (error) {
      toast((error as Error).message, 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1>{title}</h1>
      <div className="no-print flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Status({ loading, error, empty, children }: { loading?: boolean; error?: string; empty?: string | false; children?: React.ReactNode }) {
  if (error) return <div role="alert" className="panel border-danger p-4 text-danger">{error}</div>;
  if (loading) return <div className="p-6 text-muted">Loading…</div>;
  if (empty) return <div className="p-6 text-center text-muted">{empty}</div>;
  return <>{children}</>;
}

export type Column<T> = { header: string; cell: (row: T) => React.ReactNode; num?: boolean };

export function Table<T>({ columns, rows, onRow, empty = 'Nothing here yet.' }: { columns: Column<T>[]; rows: T[]; onRow?: (row: T) => void; empty?: string }) {
  if (!rows.length) return <div className="p-6 text-center text-muted">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead><tr>{columns.map((c) => <th key={c.header} className={c.num ? 'num' : ''}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={(row as { id?: string }).id ?? i} onClick={onRow && (() => onRow(row))} onKeyDown={onRow && ((e) => { if (e.key === 'Enter') onRow(row); })}
              tabIndex={onRow ? 0 : undefined} className={onRow ? 'cursor-pointer hover:bg-porcelain' : ''}>
              {columns.map((c) => <td key={c.header} className={c.num ? 'num' : ''}>{c.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
      <span className="hint">{total} total, page {page} of {pages}</span>
      <span className="flex gap-2">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </span>
    </div>
  );
}

export function Badge({ tone = 'plain', children }: { tone?: 'ok' | 'warn' | 'danger' | 'plain'; children: React.ReactNode }) {
  const tones = { ok: 'bg-[#e4f2ea] text-ok', warn: 'bg-[#f8eedb] text-brass', danger: 'bg-[#f8e5e3] text-danger', plain: 'bg-porcelain text-muted' };
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[12px] font-bold ${tones[tone]}`}>{children}</span>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, []);
  return (
    // React passes a nested dialog's close event up to its parents, so only react to our own.
    <dialog ref={ref} onClose={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`panel m-auto max-h-[92vh] w-[calc(100vw-2rem)] p-0 text-ink shadow-2xl backdrop:bg-ink/40 ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
      <div className="sticky top-0 flex items-center justify-between border-b border-line bg-white px-4 py-3">
        <h2>{title}</h2>
        <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div role="tablist" className="no-print mb-4 flex overflow-x-auto border-b border-line">
      {items.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={key === value} className="tab whitespace-nowrap" onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

// ---- Forms described as data ----
export type FieldDef = {
  key: string; label: string; required?: boolean; hint?: string; full?: boolean;
  type?: 'text' | 'email' | 'password' | 'number' | 'money' | 'percent' | 'date' | 'time' | 'textarea' | 'select' | 'checkbox' | 'multicheck' | 'customers';
  options?: [string, string][];
  show?: (values: Record<string, any>) => boolean;
};

const toForm = (f: FieldDef, value: any) => {
  if (f.type === 'money') return value === null || value === undefined ? '' : fromMillis(value);
  if (f.type === 'percent') return value === null || value === undefined ? '' : String(value / 100);
  if (f.type === 'checkbox') return !!value;
  if (f.type === 'multicheck' || f.type === 'customers') return value ?? [];
  return value ?? '';
};
const fromForm = (f: FieldDef, value: any) => {
  if (f.type === 'money') return value === '' ? null : toMillis(value);
  if (f.type === 'percent') return value === '' ? null : Math.round(Number(value) * 100);
  if (f.type === 'number') return value === '' ? null : Number(value);
  return value;
};

type Person = { id: string; name: string; phone: string };

/** Pick any number of customers by searching, however many the salon has. */
function CustomerPicker({ id, label, value, onChange }: { id: string; label: string; value: Person[]; onChange: (v: Person[]) => void }) {
  const [search, setSearch] = useState('');
  const found = useLoad(() => api<{ items: Person[] }>('customers', { query: { search: search.trim(), pageSize: 20 } }), [search]);
  const chosen = new Set(value.map((c) => c.id));
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      {value.length > 0 && (
        <div className="mb-2 flex max-h-28 flex-wrap gap-1 overflow-y-auto">
          {value.map((c) => (
            <button key={c.id} type="button" className="btn btn-sm" aria-label={`Remove ${c.name}`} onClick={() => onChange(value.filter((x) => x.id !== c.id))}>
              {c.name} <X size={14} />
            </button>
          ))}
        </div>
      )}
      <input id={id} type="search" className="input" placeholder="Search by name or number" value={search} autoComplete="off"
        onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
      <div className="mt-1 max-h-40 overflow-y-auto rounded-md border border-line p-2">
        {found.error && <div className="text-danger">{found.error}</div>}
        {found.data?.items.length === 0 && <div className="hint">No customer matches.</div>}
        {found.data?.items.map((c) => (
          <label key={c.id} className="flex items-center gap-2 py-0.5">
            <input type="checkbox" checked={chosen.has(c.id)}
              onChange={(e) => onChange(e.target.checked ? [...value, { id: c.id, name: c.name, phone: c.phone }] : value.filter((x) => x.id !== c.id))} /> {c.name} ({c.phone})
          </label>
        ))}
      </div>
      <div className="hint mt-1">{value.length} selected</div>
    </div>
  );
}

export function Field({ field: f, value, onChange }: { field: FieldDef; value: any; onChange: (v: any) => void }) {
  const id = `f-${f.key}`;
  if (f.type === 'checkbox') {
    return (
      <div>
        <label className="flex items-center gap-2 font-semibold">
          <input id={id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {f.label}
        </label>
        {f.hint && <div className="hint mt-1">{f.hint}</div>}
      </div>
    );
  }
  if (f.type === 'customers') return <CustomerPicker id={id} label={f.label} value={value} onChange={onChange} />;
  const common = { id, className: 'input', required: f.required, value: value ?? '', onChange: (e: React.ChangeEvent<any>) => onChange(e.target.value) };
  return (
    <div>
      <label className="label" htmlFor={id}>{f.label}</label>
      {f.type === 'textarea' ? <textarea {...common} rows={3} />
        : f.type === 'select' ? (
          <select {...common}>{!f.required && <option value="">None</option>}{f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        ) : f.type === 'multicheck' ? (
          <div className="max-h-44 overflow-y-auto rounded-md border border-line p-2">
            {f.options?.map(([v, l]) => (
              <label key={v} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={(value as string[]).includes(v)}
                  onChange={(e) => onChange(e.target.checked ? [...value, v] : (value as string[]).filter((x) => x !== v))} /> {l}
              </label>
            ))}
          </div>
        ) : (
          <input {...common} type={f.type === 'money' || f.type === 'percent' ? 'text' : f.type ?? 'text'}
            inputMode={f.type === 'money' || f.type === 'percent' ? 'decimal' : undefined}
            pattern={f.type === 'money' || f.type === 'percent' ? '\\d+(\\.\\d{1,3})?' : undefined}
            autoComplete={f.type === 'password' ? 'new-password' : 'off'} />
        )}
      {f.hint && <div className="hint mt-1">{f.hint}</div>}
    </div>
  );
}

export function FormModal({ title, fields, initial, onClose, onSubmit, submitLabel = 'Save', done = 'Saved', children }: {
  title: string; fields: FieldDef[]; initial: Record<string, any>; onClose: () => void;
  onSubmit: (values: Record<string, any>) => Promise<unknown>; submitLabel?: string; done?: string; children?: React.ReactNode;
}) {
  const [values, setValues] = useState<Record<string, any>>(() => Object.fromEntries(fields.map((f) => [f.key, toForm(f, initial[f.key])])));
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const visible = fields.filter((f) => !f.show || f.show(values));
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const body = Object.fromEntries(visible.map((f) => [f.key, fromForm(f, values[f.key])]));
        setBusy(true);
        setError('');
        try {
          await onSubmit(body);
          toast(done);
          onClose();
        } catch (err) {
          setError((err as Error).message); // shown beside the form, where the person is looking
          setBusy(false);
        }
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {visible.map((f) => (
            <div key={f.key} className={f.full || f.type === 'textarea' || f.type === 'multicheck' || f.type === 'customers' ? 'sm:col-span-2' : 'self-end'}>
              <Field field={f} value={values[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
            </div>
          ))}
        </div>
        {children}
        {error && <div role="alert" className="mt-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{submitLabel}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---- Date range and sales filters ----
export type RangeFilters = { preset: string; from: string; to: string; [key: string]: string };

export function useRange(preset: RangePreset = 'this_month'): [RangeFilters, (patch: Partial<RangeFilters>) => void] {
  const { today } = useApp();
  const [filters, setFilters] = useState<RangeFilters>(() => ({ preset, ...presetRange(preset, today()) }));
  return [filters, (patch) => setFilters((f) => {
    const next = { ...f, ...patch } as RangeFilters;
    if (patch.preset && patch.preset !== 'custom') Object.assign(next, presetRange(patch.preset as RangePreset, today()));
    if (patch.from || patch.to) next.preset = 'custom';
    return next;
  })];
}

const PRESETS: [string, string][] = [
  ['today', 'Today'], ['yesterday', 'Yesterday'], ['this_week', 'This week'], ['last_week', 'Last week'],
  ['this_month', 'This month'], ['last_month', 'Last month'], ['this_year', 'This year'], ['custom', 'Custom range'],
];

export function FilterBar({ filters, set, selects = [] }: {
  filters: RangeFilters; set: (p: Partial<RangeFilters>) => void;
  selects?: { key: string; all: string; options: [string, string][] }[];
}) {
  return (
    <div className="no-print mb-4 flex flex-wrap gap-2">
      <select aria-label="Period" className="input !w-auto" value={filters.preset} onChange={(e) => set({ preset: e.target.value })}>
        {PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <input aria-label="From date" type="date" className="input !w-auto" value={filters.from} max={filters.to} onChange={(e) => e.target.value && set({ from: e.target.value })} />
      <input aria-label="To date" type="date" className="input !w-auto" value={filters.to} min={filters.from} onChange={(e) => e.target.value && set({ to: e.target.value })} />
      {selects.map((s) => (
        <select key={s.key} aria-label={s.all} className="input !w-auto max-w-52" value={filters[s.key] ?? ''} onChange={(e) => set({ [s.key]: e.target.value })}>
          <option value="">{s.all}</option>
          {s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ))}
    </div>
  );
}
