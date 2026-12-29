'use client';
import { useRef, useState } from 'react';
import { PERMISSION_GROUPS } from '@/core/permissions';
import type { AuditLog, Role, Staff, StaffDay, StaffDocumentKind } from '@/core/types';
import { normalizeCnic } from '@/core/util';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { shrinkImage } from '@/lib/image';
import { Badge, FormModal, Modal, PageHeader, Status, Table, Tabs, useAction, useLoad, type FieldDef } from '@/lib/ui';

type Editing = Partial<Staff>;

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SIDES: [StaffDocumentKind, string][] = [['cnic_front', 'CNIC front'], ['cnic_back', 'CNIC back']];
/** A picked image to upload, or an uploaded one to delete, when the form is saved. */
type DocChange = { data: string } | { remove: true };

/** "Mon–Sat 09:00–17:00", grouping days that share the same hours. */
function describeSchedule(schedule: StaffDay[] | null): string {
  if (!schedule) return 'Salon hours';
  const groups = new Map<string, number[]>();
  for (const d of schedule) groups.set(`${d.start}–${d.end}`, [...(groups.get(`${d.start}–${d.end}`) ?? []), d.day]);
  return [...groups.entries()].map(([hours, days]) => `${days.map((d) => DAYS[d].slice(0, 3)).join(', ')} ${hours}`).join('; ');
}

export default function StaffAndRoles() {
  const app = useApp();
  const [tab, setTab] = useState<'staff' | 'roles'>(app.can('staff.view') ? 'staff' : 'roles');
  const roles = useLoad(() => api<Role[]>('roles'), []);
  return (
    <>
      <PageHeader title="Staff and roles" />
      <Tabs value={tab} onChange={setTab} items={[...(app.can('staff.view') ? [['staff', 'Staff']] as ['staff', string][] : []), ['roles', 'Roles and permissions']]} />
      {tab === 'staff' ? <StaffList roles={roles.data ?? []} /> : <Roles roles={roles} />}
    </>
  );
}

function StaffList({ roles }: { roles: Role[] }) {
  const app = useApp();
  const list = useLoad(() => api<Staff[]>('staff'), []);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [access, setAccess] = useState<Staff | null>(null);
  const [activity, setActivity] = useState<{ name: string; logs: AuditLog[] } | null>(null);
  const [overrides, setOverrides] = useState<{ grants: string[]; denies: string[] }>({ grants: [], denies: [] });
  const [photo, setPhoto] = useState('');
  const [schedule, setSchedule] = useState<StaffDay[] | null>(null);
  const [docs, setDocs] = useState<Partial<Record<StaffDocumentKind, DocChange>>>({});
  const [viewing, setViewing] = useState<{ title: string; data: string } | null>(null);
  // Set once a new profile is saved, so retrying after a failed image upload does not add the person twice.
  const savedId = useRef<string | null>(null);
  const { run } = useAction();
  const myBranches = app.user?.branches ?? [];
  const many = myBranches.length > 1;
  const branchName = (id: string) => myBranches.find((b) => b.id === id)?.name;

  const open = (s: Editing) => {
    setOverrides({ grants: s.grants ?? [], denies: s.denies ?? [] });
    setPhoto(s.photo ?? '');
    setSchedule(s.schedule ?? null);
    setDocs({});
    savedId.current = s.id ?? null;
    setEditing(s);
  };
  const mode = (p: string) => (overrides.grants.includes(p) ? 'allow' : overrides.denies.includes(p) ? 'deny' : '');
  const setMode = (p: string, value: string) => setOverrides((o) => ({
    grants: [...o.grants.filter((x) => x !== p), ...(value === 'allow' ? [p] : [])],
    denies: [...o.denies.filter((x) => x !== p), ...(value === 'deny' ? [p] : [])],
  }));

  const fields: FieldDef[] = [
    { key: 'name', label: 'Full name', required: true }, { key: 'designation', label: 'Designation', required: true },
    { key: 'cnic', label: 'CNIC number', required: true, hint: '13 digits, such as 35202-1234567-1' },
    { key: 'phone', label: 'Contact number', required: true }, { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'address', label: 'Address', full: true },
    { key: 'joiningDate', label: 'Joining date', type: 'date', required: true },
    { key: 'status', label: 'Employment status', type: 'select', required: true, options: [['active', 'Active'], ['inactive', 'Inactive'], ['suspended', 'Suspended'], ['terminated', 'Terminated']] },
    ...(app.can('staff.update') ? [{ key: 'salary', label: `Salary (${app.settings.currency}, optional)`, type: 'money' as const, full: true }] : []),
    { key: 'roleIds', label: 'Roles', type: 'multicheck', options: roles.map((r) => [r.id, r.name]) },
    ...(many ? [{ key: 'branchIds', label: 'Works at', type: 'multicheck' as const, full: true,
      options: myBranches.map((b): [string, string] => [b.id, b.active ? b.name : `${b.name} (closed)`]),
      hint: 'They see the sales, cash, stock and attendance of these branches only, unless they may see every branch.' }] : []),
  ];

  return (
    <>
      {app.can('staff.create') && <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={() => open({ status: 'active', joiningDate: app.today(), roleIds: [], branchIds: [app.currentBranch?.id ?? myBranches.find((b) => b.active)?.id].filter((x): x is string => !!x) })}>Add staff member</button></div>}
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          <Table rows={list.data ?? []} empty="No staff yet." columns={[
            { header: 'Name', cell: (s) => (
              <div className="flex items-center gap-2">
                {s.photo ? <img src={s.photo} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-porcelain font-bold">{s.name[0]}</span>}
                <div><strong>{s.name}</strong><div className="hint">{s.designation}</div></div>
              </div>
            ) },
            { header: 'Contact', cell: (s) => <>{s.phone}<div className="hint">{s.email}</div></> },
            { header: 'CNIC', cell: (s) => (
              <>
                <span className="whitespace-nowrap tabular-nums">{s.cnic || <Badge tone="warn">Missing</Badge>}</span>
                {app.can('staff.update') && <div className="hint">{s.hasCnicFront && s.hasCnicBack ? 'Card on file' : s.hasCnicFront || s.hasCnicBack ? 'One side on file' : 'No card image'}</div>}
              </>
            ) },
            ...(many ? [{ header: 'Branches', cell: (s: Staff) => s.branchIds.map(branchName).filter(Boolean).join(', ') }] : []),
            { header: 'Working days', cell: (s) => <span className={s.schedule ? '' : 'text-muted'}>{describeSchedule(s.schedule)}</span> },
            { header: 'Joined', cell: (s) => s.joiningDate },
            { header: 'Roles', cell: (s) => s.roleIds.map((id) => roles.find((r) => r.id === id)?.name).join(', ') },
            { header: 'Status', cell: (s) => <Badge tone={s.status === 'active' ? 'ok' : 'warn'}>{s.status}</Badge> },
            { header: 'Portal', cell: (s) => <Badge tone={s.portalEnabled ? 'ok' : 'plain'}>{s.portalEnabled ? 'Enabled' : 'Off'}</Badge> },
            { header: '', cell: (s) => app.can('staff.update') && (
              <div className="flex justify-end gap-1">
                <button className="btn btn-sm" onClick={() => open(s)}>Edit</button>
                <button className="btn btn-sm" onClick={() => setAccess(s)}>Login</button>
                <button className="btn btn-sm" onClick={() => run(async () => setActivity({ name: s.name, logs: await api<AuditLog[]>(`staff/${s.id}/activity`) }))}>Activity</button>
              </div>
            ) },
          ]} />
        </Status>
      </div>

      {editing && (
        <FormModal title={editing.id ? 'Edit staff member' : 'Add staff member'} fields={fields} initial={editing} onClose={() => setEditing(null)}
          onSubmit={async (body) => {
            const cnic = normalizeCnic(body.cnic);
            if (!cnic) throw new Error('CNIC must be 13 digits, such as 35202-1234567-1.');
            if (schedule && !schedule.length) throw new Error('Choose at least one working day, or use the salon hours.');
            if (schedule?.some((d) => !d.start || !d.end)) throw new Error('Enter a start and end time for each working day.');
            const id = savedId.current;
            const saved = await api<Staff>(id ? `staff/${id}` : 'staff', { method: id ? 'PATCH' : 'POST', body: { ...body, cnic, ...overrides, photo, schedule } });
            savedId.current = saved.id;
            try {
              for (const [kind, change] of Object.entries(docs) as [StaffDocumentKind, DocChange][]) {
                if ('data' in change) await api(`staff/${saved.id}/documents/${kind}`, { method: 'POST', body: { data: change.data } });
                else await api(`staff/${saved.id}/documents/${kind}`, { method: 'DELETE' });
                setDocs((d) => { const { [kind]: _, ...rest } = d; return rest; });
              }
            } finally {
              await list.reload();
            }
          }}>
          <ScheduleEditor value={schedule} onChange={setSchedule} salon={`${app.settings.workingDays.map((d) => DAYS[d].slice(0, 3)).join(', ')} ${app.settings.workStart}–${app.settings.workEnd}`} />
          <fieldset className="mt-3">
            <legend className="label">CNIC card images (PNG or JPEG; large photos are reduced automatically)</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {SIDES.map(([kind, label]) => {
                const change = docs[kind];
                const uploaded = !!editing[kind === 'cnic_front' ? 'hasCnicFront' : 'hasCnicBack'];
                const pending = change && 'data' in change ? change.data : '';
                const has = !!pending || (uploaded && !(change && 'remove' in change));
                return (
                  <div key={kind} className="rounded-md border border-line p-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <strong>{label}</strong>
                      <Badge tone={has ? 'ok' : 'plain'}>{pending ? 'Ready to upload' : has ? 'On file' : change ? 'Will be removed' : 'None'}</Badge>
                    </div>
                    {pending && <img src={pending} alt={`${label} preview`} className="mb-2 max-h-28 w-full rounded object-contain" />}
                    <input aria-label={`${label} image`} type="file" accept="image/png,image/jpeg" className="w-full text-[13px]" onChange={async (e) => {
                      const input = e.target;
                      const file = input.files?.[0];
                      if (!file) return;
                      try {
                        const data = await shrinkImage(file);
                        setDocs((d) => ({ ...d, [kind]: { data } }));
                      } catch (error) {
                        app.toast((error as Error).message, 'error');
                        input.value = '';
                      }
                    }} />
                    <div className="mt-1 flex gap-1">
                      {uploaded && !change && editing.id && (
                        <button type="button" className="btn btn-sm" onClick={() => run(async () => {
                          const doc = await api<{ data: string }>(`staff/${editing.id}/documents/${kind}`);
                          setViewing({ title: `${label}: ${editing.name}`, data: doc.data });
                        })}>View</button>
                      )}
                      {uploaded && !change && <button type="button" className="btn btn-sm btn-danger" onClick={() => setDocs((d) => ({ ...d, [kind]: { remove: true } }))}>Remove</button>}
                      {change && <button type="button" className="btn btn-sm" onClick={() => setDocs((d) => { const { [kind]: _, ...rest } = d; return rest; })}>Undo</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-3">
            <label className="label" htmlFor="photo">Profile picture (optional, PNG or JPEG under 200 KB)</label>
            <input id="photo" type="file" accept="image/png,image/jpeg" onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 200_000) { app.toast('Choose an image under 200 KB.', 'error'); e.target.value = ''; return; }
              const reader = new FileReader();
              reader.onload = () => setPhoto(String(reader.result));
              reader.readAsDataURL(file);
            }} />
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer font-bold">Individual permission overrides ({overrides.grants.length + overrides.denies.length})</summary>
            <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-line">
              {PERMISSION_GROUPS.flatMap((g) => g.items).map(([key, label]) => (
                <div key={key} className="flex items-center justify-between gap-2 border-b border-line px-2 py-1 last:border-0">
                  <span>{label}</span>
                  <select aria-label={`Override for ${label}`} className="input !w-32" value={mode(key)} onChange={(e) => setMode(key, e.target.value)}>
                    <option value="">From role</option><option value="allow">Allow</option><option value="deny">Block</option>
                  </select>
                </div>
              ))}
            </div>
          </details>
        </FormModal>
      )}

      {viewing && (
        <Modal title={viewing.title} onClose={() => setViewing(null)} wide>
          <img src={viewing.data} alt={viewing.title} className="mx-auto max-h-[70vh] w-auto" />
        </Modal>
      )}

      {access && (
        <FormModal title={`Portal access: ${access.name}`} onClose={() => setAccess(null)}
          initial={{ enabled: access.userId ? access.portalEnabled : true }}
          fields={[
            { key: 'enabled', label: 'Allow this person to sign in', type: 'checkbox', full: true },
            { key: 'password', label: access.userId ? 'New password (leave blank to keep)' : 'Password', type: 'password', full: true,
              hint: `Signs in with ${access.email}. At least 10 characters with upper case, lower case and a number.` },
          ]}
          onSubmit={async (body) => { await api(`staff/${access.id}/access`, { method: 'POST', body }); await list.reload(); }}>
          {access.userId && (
            <button type="button" className="btn btn-danger mt-3" onClick={() => run(() => api(`staff/${access.id}/revoke-sessions`, { method: 'POST' }), 'Signed out of all devices')}>
              Sign out of all devices
            </button>
          )}
        </FormModal>
      )}

      {activity && (
        <Modal title={`Sign-ins and activity: ${activity.name}`} onClose={() => setActivity(null)}>
          <Table rows={activity.logs} empty="No activity recorded." columns={[
            { header: 'When', cell: (l) => app.dateTime(l.createdAt) },
            { header: 'Action', cell: (l) => `${l.module}: ${l.action.replace(/_/g, ' ')}` },
            { header: 'IP address', cell: (l) => l.ip },
          ]} />
        </Modal>
      )}
    </>
  );
}

/** Each person's own working days and hours, or the salon's. */
function ScheduleEditor({ value, onChange, salon }: { value: StaffDay[] | null; onChange: (v: StaffDay[] | null) => void; salon: string }) {
  const custom = value !== null;
  const [last, setLast] = useState({ start: '10:00', end: '18:00' });
  const row = (day: number) => value?.find((d) => d.day === day);
  const setDay = (day: number, patch: Partial<StaffDay> | null) => {
    const others = (value ?? []).filter((d) => d.day !== day);
    if (patch === null) return onChange(others);
    const next = { ...(row(day) ?? { day, ...last }), ...patch };
    if (next.start && next.end) setLast({ start: next.start, end: next.end });
    onChange([...others, next].sort((a, b) => a.day - b.day));
  };
  return (
    <fieldset className="mt-3">
      <legend className="label">Working days and hours</legend>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={!custom} onChange={(e) => onChange(e.target.checked ? null : [1, 2, 3, 4, 6].map((day) => ({ day, ...last })))} />
        Same as the salon ({salon})
      </label>
      {custom && (
        <div className="mt-2 rounded-md border border-line">
          {DAYS.map((name, day) => {
            const d = row(day);
            return (
              <div key={day} className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1 last:border-0">
                <label className="flex w-32 items-center gap-2">
                  <input type="checkbox" checked={!!d} onChange={(e) => setDay(day, e.target.checked ? {} : null)} /> {name}
                </label>
                {d ? (
                  <>
                    <input aria-label={`${name} start`} type="time" className="input !w-auto" required value={d.start} onChange={(e) => setDay(day, { start: e.target.value })} />
                    <span>to</span>
                    <input aria-label={`${name} end`} type="time" className="input !w-auto" required value={d.end} onChange={(e) => setDay(day, { end: e.target.value })} />
                    {d.end && d.start && d.end <= d.start && <span className="hint">ends next day</span>}
                  </>
                ) : <span className="hint">Day off</span>}
              </div>
            );
          })}
          {value!.length > 1 && (
            <div className="px-2 py-1">
              <button type="button" className="btn btn-sm" onClick={() => onChange(value!.map((d) => ({ ...d, start: value![0].start, end: value![0].end })))}>
                Use {DAYS[value![0].day]}&apos;s hours for every day
              </button>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}

function Roles({ roles }: { roles: { data: Role[] | null; error: string; loading: boolean; reload: () => Promise<void> } }) {
  const app = useApp();
  const [editing, setEditing] = useState<Partial<Role> | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const { run } = useAction();
  const manage = app.can('roles.manage');
  const open = (r: Partial<Role>) => { setSelected(r.permissions ?? []); setEditing(r); };

  return (
    <>
      {manage && <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={() => open({})}>Add role</button></div>}
      <div className="panel">
        <Status error={roles.error} loading={!roles.data && roles.loading}>
          <Table rows={roles.data ?? []} empty="No roles yet." columns={[
            { header: 'Role', cell: (r) => <><strong>{r.name}</strong><div className="hint">{r.description}</div></> },
            { header: 'Permissions', num: true, cell: (r) => r.permissions.length },
            { header: '', cell: (r) => manage && (
              <div className="flex justify-end gap-1">
                <button className="btn btn-sm" onClick={() => open(r)}>Edit</button>
                <button className="btn btn-sm btn-danger" onClick={async () => {
                  if (confirm(`Delete the role "${r.name}"?`) && await run(() => api(`roles/${r.id}`, { method: 'DELETE' }), 'Deleted')) void roles.reload();
                }}>Delete</button>
              </div>
            ) },
          ]} />
        </Status>
      </div>
      {editing && (
        <FormModal title={editing.id ? 'Edit role' : 'Add role'} initial={editing} onClose={() => setEditing(null)}
          fields={[{ key: 'name', label: 'Role name', required: true }, { key: 'description', label: 'Description' }]}
          onSubmit={async (body) => {
            await api(editing.id ? `roles/${editing.id}` : 'roles', { method: editing.id ? 'PATCH' : 'POST', body: { ...body, permissions: selected } });
            await roles.reload();
          }}>
          <div className="mt-3 max-h-72 overflow-y-auto rounded-md border border-line p-3">
            {PERMISSION_GROUPS.map((g) => (
              <fieldset key={g.module} className="mb-2">
                <legend className="font-extrabold">{g.module}</legend>
                {g.items.map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 py-0.5">
                    <input type="checkbox" checked={selected.includes(key)} onChange={(e) => setSelected(e.target.checked ? [...selected, key] : selected.filter((p) => p !== key))} /> {label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </FormModal>
      )}
    </>
  );
}
