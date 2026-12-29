'use client';
import { useEffect, useState } from 'react';
import type { DaySummary } from '@/core/attendance';
import type { AttendanceRecord } from '@/core/types';
import { useManyBranches } from '@/lib/branch';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Badge, FilterBar, FormModal, PageHeader, Status, Table, Tabs, useAction, useLoad, useRange, type FieldDef } from '@/lib/ui';

type Summary = { staffId: string; staffName: string; expectedDays: number; presentDays: number; attendancePct: number; minutes: number; overtimeMinutes: number; lateDays: number; earlyDays: number; missingCheckouts: number };
type Data = { records: AttendanceRecord[]; days: DaySummary[]; summary: Summary[]; open?: boolean };
type TodayRow = { staffId: string; staffName: string; designation: string; status: 'in' | 'out' | 'absent' | 'off'; shiftStart: string | null; shiftEnd: string | null; firstIn: string | null; lastOut: string | null; lateMinutes: number; earlyMinutes: number; minutes: number };
type Tab = 'today' | 'history' | 'summary' | 'mine';

export const hours = (m: number) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;

export default function Attendance() {
  const app = useApp();
  const all = app.can('attendance.view');
  const tabs: [Tab, string][] = [
    ...(all ? [['today', 'Today'], ['history', 'History'], ['summary', 'Summary']] as [Tab, string][] : []),
    ...(app.can('attendance.view_own') || app.can('attendance.self') ? [['mine', 'My attendance']] as [Tab, string][] : []),
  ];
  const [tab, setTab] = useState<Tab>(tabs[0]?.[0] ?? 'mine');
  const [filters, setFilters] = useRange('this_month');
  const [manual, setManual] = useState<Partial<AttendanceRecord> | null>(null);
  const [version, setVersion] = useState(0);
  const options = useLoad(async () => (all || app.can('attendance.manage')
    ? (await api<{ staff: { id: string; name: string }[] }>('staff/options')).staff : []), []);

  // Refresh when a new fingerprint event arrives.
  const lastEvent = app.notifications.items.find((n) => n.type === 'attendance')?.id;
  useEffect(() => { setVersion((v) => v + 1); }, [lastEvent]);

  const manualFields: FieldDef[] = [
    ...(manual?.id ? [] : [{ key: 'staffId', label: 'Staff member', type: 'select' as const, required: true, full: true, options: [['', 'Choose…'], ...(options.data ?? []).map((s) => [s.id, s.name])] as [string, string][] }]),
    { key: 'date', label: 'Date', type: 'date', required: true, full: true },
    { key: 'checkIn', label: 'Check-in time', type: 'time', required: true },
    { key: 'checkOut', label: 'Check-out time', type: 'time' },
    { key: 'reason', label: 'Reason for manual entry', required: true, full: true },
    { key: 'remarks', label: 'Remarks', type: 'textarea' },
  ];

  return (
    <>
      <PageHeader title="Attendance">
        {app.can('attendance.manage') && <button className="btn btn-primary" onClick={() => setManual({ date: app.today() })}>Record manually</button>}
      </PageHeader>
      <Tabs value={tab} onChange={setTab} items={tabs} />
      {tab !== 'today' && <FilterBar filters={filters} set={setFilters} selects={tab === 'mine' ? [] : [{ key: 'staffId', all: 'All staff', options: (options.data ?? []).map((s) => [s.id, s.name]) }]} />}
      {tab === 'today' && all && <Today version={version} />}
      {(tab === 'history' || tab === 'summary') && all && (
        <Ranged path="attendance" filters={filters} version={version} view={tab}
          onEdit={app.can('attendance.manage') ? (r) => setManual({ ...r, date: r.date, checkIn: app.time(r.checkIn), checkOut: r.checkOut ? app.time(r.checkOut) : '', reason: '' }) : undefined} />
      )}
      {tab === 'mine' && <Ranged path="attendance/me" filters={filters} version={version} view="mine" onChange={() => setVersion((v) => v + 1)} />}
      {manual && (
        <FormModal title={manual.id ? `Correct entry: ${manual.staffName}` : 'Record attendance manually'} fields={manualFields} initial={manual} onClose={() => setManual(null)}
          onSubmit={async (body) => {
            await api(manual.id ? `attendance/${manual.id}` : 'attendance/manual', { method: manual.id ? 'PATCH' : 'POST', body });
            setVersion((v) => v + 1);
            void app.refreshNotifications();
          }} />
      )}
    </>
  );
}

function Today({ version }: { version: number }) {
  const app = useApp();
  const data = useLoad(() => api<TodayRow[]>('attendance/today'), [version]);
  const rows = data.data ?? [];
  const count = (s: TodayRow['status']) => rows.filter((r) => r.status === s).length;
  return (
    <Status error={data.error} loading={!data.data && data.loading}>
      <div className="mb-3 flex flex-wrap gap-4 font-semibold">
        <span>Checked in: {count('in')}</span><span>Checked out: {count('out')}</span><span>Not in: {count('absent')}</span>
        <span>Day off: {count('off')}</span><span>Late: {rows.filter((r) => r.lateMinutes).length}</span>
      </div>
      <div className="panel">
        <Table rows={rows} empty="No active staff." columns={[
          { header: 'Staff', cell: (r) => <><strong>{r.staffName}</strong><div className="hint">{r.designation}</div></> },
          { header: 'Today\'s shift', cell: (r) => (r.shiftStart ? `${r.shiftStart}–${r.shiftEnd}` : <span className="text-muted">Day off</span>) },
          { header: 'Status', cell: (r) => <Badge tone={r.status === 'in' ? 'ok' : r.status === 'absent' ? 'warn' : 'plain'}>{({ in: 'Checked in', out: 'Checked out', absent: 'Not in', off: 'Day off' } as const)[r.status]}</Badge> },
          { header: 'First in', cell: (r) => (r.firstIn ? app.time(r.firstIn) : '') },
          { header: 'Last out', cell: (r) => (r.lastOut ? app.time(r.lastOut) : '') },
          { header: 'Late', num: true, cell: (r) => (r.lateMinutes ? `${r.lateMinutes} min` : '') },
          { header: 'Left early', num: true, cell: (r) => (r.earlyMinutes ? `${r.earlyMinutes} min` : '') },
        ]} />
      </div>
    </Status>
  );
}

function Ranged({ path, filters, version, view, onEdit, onChange }: {
  path: string; filters: Record<string, string>; version: number; view: 'history' | 'summary' | 'mine';
  onEdit?: (r: AttendanceRecord) => void; onChange?: () => void;
}) {
  const app = useApp();
  const { preset, ...query } = filters;
  const data = useLoad(() => api<Data>(path, { query }), [path, JSON.stringify(query), version]);
  const { busy, run } = useAction();
  const many = useManyBranches();
  const d = data.data;

  return (
    <Status error={data.error} loading={!d && data.loading}>
      {d && view === 'mine' && app.can('attendance.self') && app.user!.staffId && (
        <button className="btn btn-primary mb-3" disabled={busy} onClick={async () => {
          if (await run(() => api('attendance/self', { method: 'POST' }), d.open ? 'Checked out' : 'Checked in')) { onChange?.(); void app.refreshNotifications(); }
        }}>{d.open ? 'Check out now' : 'Check in now'}</button>
      )}
      {d && view === 'mine' && !app.user!.staffId && <p className="mb-3 text-muted">This login is not linked to a staff profile.</p>}
      {d && view !== 'history' && d.summary.length > 0 && (
        <div className="panel mb-4">
          <Table rows={d.summary} columns={[
            { header: 'Staff', cell: (s) => <strong>{s.staffName}</strong> },
            { header: 'Present', num: true, cell: (s) => `${s.presentDays} of ${s.expectedDays} working days` },
            { header: 'Attendance', num: true, cell: (s) => `${s.attendancePct}%` },
            { header: 'Working hours', num: true, cell: (s) => hours(s.minutes) },
            { header: 'Overtime', num: true, cell: (s) => hours(s.overtimeMinutes) },
            { header: 'Late days', num: true, cell: (s) => s.lateDays },
            { header: 'Early leaves', num: true, cell: (s) => s.earlyDays },
            { header: 'Missing check-outs', num: true, cell: (s) => s.missingCheckouts },
          ]} />
        </div>
      )}
      {d && view !== 'summary' && (
        <div className="panel">
          <Table rows={d.records} empty="No attendance in this period." columns={[
            { header: 'Date', cell: (r) => r.date },
            { header: 'Staff', cell: (r) => <strong>{r.staffName}</strong> },
            { header: 'Check-in', cell: (r) => app.time(r.checkIn) },
            { header: 'Check-out', cell: (r) => (r.checkOut ? app.time(r.checkOut) : <Badge tone="warn">Open</Badge>) },
            ...(many ? [{ header: 'Checked in at', cell: (r: AttendanceRecord) => r.branchName ?? '' }] : []),
            { header: 'Source', cell: (r) => <Badge tone={r.source === 'manual' || r.outSource === 'manual' ? 'warn' : 'plain'}>{r.outSource && r.outSource !== r.source ? `${r.source} / ${r.outSource}` : r.source}</Badge> },
            { header: 'Reason and remarks', cell: (r) => <>{r.reason}{r.remarks && <div className="hint">{r.remarks}</div>}{r.source === 'manual' && <div className="hint">By {r.createdByName}</div>}</> },
            ...(onEdit ? [{ header: '', cell: (r: AttendanceRecord) => <button className="btn btn-sm" onClick={() => onEdit(r)}>Correct</button> }] : []),
          ]} />
        </div>
      )}
    </Status>
  );
}
