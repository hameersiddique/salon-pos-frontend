'use client';
import { useState } from 'react';
import { fromMillis } from '@/core/money';
import type { Settings } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Field, PageHeader, useAction, type FieldDef } from '@/lib/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const SECTIONS: { title: string; fields: FieldDef[] }[] = [
  { title: 'Salon', fields: [
    { key: 'salonName', label: 'Salon name', required: true }, { key: 'phone', label: 'Phone' },
    { key: 'email', label: 'Email', type: 'email' }, { key: 'address', label: 'Address' },
  ] },
  { title: 'Money and tax', fields: [
    { key: 'currency', label: 'Currency code', required: true },
    { key: 'precision', label: 'Decimal places', type: 'select', required: true, options: [['3', '3 (KWD, BHD, OMR)'], ['2', '2']] },
    { key: 'countryCode', label: 'Phone country code', required: true },
    { key: 'taxRatePercent', label: 'Tax rate in percent (0 for none)', required: true },
    { key: 'taxLabel', label: 'Tax name on receipts' },
    { key: 'taxInclusive', label: 'Prices already include tax', type: 'checkbox' },
    { key: 'customerDiscountOrder', label: 'Customer discount is applied', type: 'select', required: true, options: [['after_deal', 'After the deal discount'], ['before_deal', 'Before the deal discount']] },
  ] },
  { title: 'Receipt', fields: [
    { key: 'receiptWidth', label: 'Default paper width', type: 'select', required: true, options: [['80', '80 mm'], ['58', '58 mm']] },
    { key: 'receiptFooter', label: 'Footer message' },
    { key: 'receiptShowPhone', label: 'Print customer number', type: 'checkbox' },
    { key: 'receiptShowStaff', label: 'Show staff name (printed and WhatsApp receipts)', type: 'checkbox' },
    { key: 'whatsappMessage', label: 'WhatsApp message sent with the receipt picture', type: 'textarea',
      hint: '{customer}, {salon}, {receipt} and {total} are filled in. For example: Assalam o Alaikum {customer}, thank you for visiting {salon}.' },
  ] },
  { title: 'Working hours and attendance', fields: [
    { key: 'workStart', label: 'Opening time', type: 'time', required: true }, { key: 'workEnd', label: 'Closing time', type: 'time', required: true },
    { key: 'graceMinutes', label: 'Late after (minutes)', type: 'number', required: true },
    { key: 'earlyGraceMinutes', label: 'Early leave before (minutes)', type: 'number', required: true },
    { key: 'duplicateScanMinutes', label: 'Ignore repeat scans within (minutes)', type: 'number', required: true },
    { key: 'maxShiftHours', label: 'Longest shift (hours)', type: 'number', required: true },
    { key: 'allowMultipleShifts', label: 'Allow more than one shift a day', type: 'checkbox' },
  ] },
];

export default function SettingsPage() {
  const app = useApp();
  const [values, setValues] = useState<Record<string, any>>(() => ({
    ...app.settings, precision: String(app.settings.precision), receiptWidth: String(app.settings.receiptWidth),
    taxRatePercent: String(app.settings.taxRate / 100),
  }));
  const [methods, setMethods] = useState(app.settings.paymentMethods);
  const [categories, setCategories] = useState(app.settings.expenseCategories.join(', '));
  const { busy, run } = useAction();
  const set = (key: string, value: unknown) => setValues((v) => ({ ...v, [key]: value }));

  const save = () => run(async () => {
    const { taxRatePercent, loyalty: _loyalty, ...rest } = values; // the stamp card is saved on its own page
    const body: Settings = {
      ...(rest as Settings),
      precision: Number(values.precision), receiptWidth: Number(values.receiptWidth) as 58 | 80,
      taxRate: Math.round(Number(taxRatePercent) * 100),
      graceMinutes: Number(values.graceMinutes), earlyGraceMinutes: Number(values.earlyGraceMinutes),
      duplicateScanMinutes: Number(values.duplicateScanMinutes), maxShiftHours: Number(values.maxShiftHours),
      paymentMethods: methods.filter((m) => m.name.trim()).map((m) => ({ ...m, code: m.code || m.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') })),
      expenseCategories: categories.split(',').map((c) => c.trim()).filter(Boolean),
    };
    await api('settings', { method: 'PATCH', body });
    await app.reloadSettings();
  }, 'Settings saved');

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="max-w-3xl">
      <PageHeader title="Settings"><button className="btn btn-primary" disabled={busy}>Save settings</button></PageHeader>
      {SECTIONS.map((section) => (
        <section key={section.title} className="panel mb-4 p-4">
          <h2 className="mb-3">{section.title}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {section.fields.map((f) => <div key={f.key} className="self-end"><Field field={f} value={values[f.key]} onChange={(v) => set(f.key, v)} /></div>)}
          </div>
          {section.title === 'Salon' && (
            <div className="mt-3">
              <label className="label" htmlFor="logo">Logo (PNG or JPEG under 200 KB)</label>
              <div className="flex flex-wrap items-center gap-3">
                {values.logo && <img src={values.logo} alt="Current logo" className="h-12" />}
                <input id="logo" type="file" accept="image/png,image/jpeg" onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 200_000) { app.toast('Choose an image under 200 KB.', 'error'); return; }
                  const reader = new FileReader();
                  reader.onload = () => set('logo', String(reader.result));
                  reader.readAsDataURL(file);
                }} />
                {values.logo && <button type="button" className="btn btn-sm" onClick={() => set('logo', '')}>Remove logo</button>}
              </div>
            </div>
          )}
          {section.title === 'Working hours and attendance' && (
            <fieldset className="mt-3">
              <legend className="label">Working days</legend>
              <div className="flex flex-wrap gap-3">
                {DAYS.map((d, i) => (
                  <label key={d} className="flex items-center gap-1">
                    <input type="checkbox" checked={values.workingDays.includes(i)} onChange={(e) => set('workingDays', e.target.checked ? [...values.workingDays, i].sort() : values.workingDays.filter((x: number) => x !== i))} /> {d}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </section>
      ))}
      <section className="panel mb-4 p-4">
        <h2 className="mb-3">Payment methods</h2>
        {methods.map((m, i) => (
          <div key={i} className="mb-2 flex items-center gap-2">
            <input aria-label="Payment method name" className="input max-w-xs" value={m.name} onChange={(e) => setMethods(methods.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <label className="flex items-center gap-1"><input type="checkbox" checked={m.active} onChange={(e) => setMethods(methods.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /> Active</label>
          </div>
        ))}
        <button type="button" className="btn btn-sm" onClick={() => setMethods([...methods, { code: '', name: '', active: true }])}>Add payment method</button>
      </section>
      <section className="panel p-4">
        <label className="label" htmlFor="cats">Expense categories (separate with commas)</label>
        <input id="cats" className="input" value={categories} onChange={(e) => setCategories(e.target.value)} />
        <p className="hint mt-2">Customer discount rules and deals are managed on their own pages. Devices are under Fingerprint devices. Example price: {fromMillis(2500, Number(values.precision))} {values.currency}.</p>
      </section>
    </form>
  );
}
