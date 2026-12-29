'use client';
import { useState } from 'react';
import { PERMISSION_GROUPS } from '@/core/permissions';
import type { AuditLog, Role, Staff } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Badge, FormModal, Modal, PageHeader, Status, Table, Tabs, useAction, useLoad, type FieldDef } from '@/lib/ui';

type Editing = Partial<Staff>;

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
  const { run } = useAction();

  const open = (s: Editing) => {
    setOverrides({ grants: s.grants ?? [], denies: s.denies ?? [] });
    setPhoto(s.photo ?? '');
    setEditing(s);
  };
  const mode = (p: string) => (overrides.grants.includes(p) ? 'allow' : overrides.denies.includes(p) ? 'deny' : '');
  const setMode = (p: string, value: string) => setOverrides((o) => ({
    grants: [...o.grants.filter((x) => x !== p), ...(value === 'allow' ? [p] : [])],
    denies: [...o.denies.filter((x) => x !== p), ...(value === 'deny' ? [p] : [])],
  }));

  const fields: FieldDef[] = [
    { key: 'name', label: 'Full name', required: true }, { key: 'designation', label: 'Designation', required: true },
    { key: 'phone', label: 'Contact number', required: true }, { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'address', label: 'Address', full: true },
    { key: 'joiningDate', label: 'Joining date', type: 'date', required: true },
    { key: 'status', label: 'Employment status', type: 'select', required: true, options: [['active', 'Active'], ['inactive', 'Inactive'], ['suspended', 'Suspended'], ['terminated', 'Terminated']] },
    { key: 'shiftStart', label: 'Own shift start', type: 'time', hint: 'Blank uses salon hours.' }, { key: 'shiftEnd', label: 'Own shift end', type: 'time' },
    ...(app.can('staff.update') ? [{ key: 'salary', label: `Salary (${app.settings.currency}, optional)`, type: 'money' as const, full: true }] : []),
    { key: 'roleIds', label: 'Roles', type: 'multicheck', options: roles.map((r) => [r.id, r.name]) },
  ];

  return (
    <>
      {app.can('staff.create') && <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={() => open({ status: 'active', joiningDate: app.today(), roleIds: [] })}>Add staff member</button></div>}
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
            await api(editing.id ? `staff/${editing.id}` : 'staff', { method: editing.id ? 'PATCH' : 'POST', body: { ...body, ...overrides, photo } });
            await list.reload();
          }}>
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
