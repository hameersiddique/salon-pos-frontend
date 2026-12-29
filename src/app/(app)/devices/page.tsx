'use client';
import { useState } from 'react';
import type { Device } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useManyBranches } from '@/lib/branch';
import { Badge, FormModal, Modal, PageHeader, Status, Table, useAction, useLoad } from '@/lib/ui';

type Mapping = { id: string; deviceUserId: string; staffId: string; staffName: string };
type StaffOption = { id: string; name: string };

export default function Devices() {
  const app = useApp();
  const list = useLoad(() => api<Device[]>('devices'), []);
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState('');
  const [linking, setLinking] = useState<Device | null>(null);
  const { run } = useAction();
  const many = useManyBranches();
  const branchOptions = (app.user?.branches ?? []).filter((b) => b.active).map((b): [string, string] => [b.id, b.name]);

  return (
    <>
      <PageHeader title="Fingerprint devices">
        <button className="btn btn-primary" onClick={() => setAdding(true)}>Add device</button>
      </PageHeader>
      <p className="hint mb-3 max-w-2xl">
        Enrol fingerprints on the device itself, then link each device user number to a staff member here. This system stores only that number, never fingerprint images or templates.
      </p>
      <div className="panel">
        <Status error={list.error} loading={!list.data && list.loading}>
          <Table rows={list.data ?? []} empty="No device added yet." columns={[
            { header: 'Device', cell: (d) => <><strong>{d.name}</strong><div className="hint">{d.serialNumber}</div></> },
            ...(many ? [{ header: 'Branch', cell: (d: Device) => d.branchName }] : []),
            { header: 'Type', cell: (d) => ({ generic: 'Bridge or webhook', zkteco: 'ZKTeco push', simulator: 'Simulator' })[d.type] },
            { header: 'Connection', cell: (d) => <Badge tone={d.online ? 'ok' : 'warn'}>{!d.active ? 'Disabled' : d.online ? 'Online' : 'Not reporting'}</Badge> },
            { header: 'Last seen', cell: (d) => (d.lastSeenAt ? app.dateTime(d.lastSeenAt) : 'Never') },
            { header: 'Linked staff', num: true, cell: (d) => d.mappingCount },
            { header: '', cell: (d) => (
              <div className="flex justify-end gap-1">
                <button className="btn btn-sm" onClick={() => setLinking(d)}>Staff links</button>
                <button className="btn btn-sm" onClick={async () => {
                  if (await run(() => api(`devices/${d.id}`, { method: 'PATCH', body: { active: !d.active } }), d.active ? 'Disabled' : 'Enabled')) void list.reload();
                }}>{d.active ? 'Disable' : 'Enable'}</button>
                <button className="btn btn-sm" onClick={async () => {
                  if (!confirm('Issue a new key? The old key stops working immediately.')) return;
                  await run(async () => setSecret((await api<{ apiKey: string }>(`devices/${d.id}/rotate-key`, { method: 'POST' })).apiKey));
                }}>New key</button>
              </div>
            ) },
          ]} />
        </Status>
      </div>
      {adding && (
        <FormModal title="Add device" done="Device added" onClose={() => setAdding(false)}
          initial={{ type: 'generic', branchId: app.currentBranch?.active ? app.currentBranch.id : branchOptions[0]?.[0] }}
          fields={[
            { key: 'name', label: 'Name', required: true, full: true },
            ...(many ? [{ key: 'branchId', label: 'Branch it is fitted in', type: 'select' as const, required: true, full: true, options: branchOptions }] : []),
            { key: 'type', label: 'Connection type', type: 'select', required: true, full: true, options: [['generic', 'Bridge or webhook (sends events with a key)'], ['zkteco', 'ZKTeco push (ADMS)'], ['simulator', 'Simulator for testing']] },
            { key: 'serialNumber', label: 'Serial number', required: true, full: true },
          ]}
          onSubmit={async (body) => { setSecret((await api<{ apiKey: string }>('devices', { method: 'POST', body })).apiKey); await list.reload(); }} />
      )}
      {secret && (
        <Modal title="Device key" onClose={() => setSecret('')}>
          <p className="mb-2">Copy this key into the bridge program now. It is not shown again.</p>
          <code className="block break-all rounded-md bg-porcelain p-3">{secret}</code>
          <button className="btn mt-3" onClick={() => run(() => navigator.clipboard.writeText(secret), 'Copied')}>Copy key</button>
        </Modal>
      )}
      {linking && <Links device={linking} onClose={() => { setLinking(null); void list.reload(); }} />}
    </>
  );
}

function Links({ device, onClose }: { device: Device; onClose: () => void }) {
  const app = useApp();
  const data = useLoad(() => Promise.all([api<Mapping[]>(`devices/${device.id}/mappings`), api<{ staff: StaffOption[] }>('staff/options')]), [device.id]);
  const [staffId, setStaffId] = useState('');
  const [number, setNumber] = useState('');
  const { busy, run } = useAction();
  const [mappings, options] = data.data ?? [[], { staff: [] }];
  const simulate = device.type === 'simulator';

  return (
    <Modal title={`Staff links: ${device.name}`} onClose={onClose}>
      <Status error={data.error} loading={!data.data && data.loading}>
        <Table rows={mappings} empty="No staff linked yet." columns={[
          { header: 'Device user number', cell: (m) => m.deviceUserId },
          { header: 'Staff', cell: (m) => m.staffName },
          { header: '', cell: (m) => (
            <div className="flex justify-end gap-1">
              {simulate && <button className="btn btn-sm" onClick={() => run(async () => {
                const result = await api<{ outcome: string; reason: string }>('attendance/simulate', { method: 'POST', body: { staffId: m.staffId, deviceId: device.id } });
                if (result.outcome === 'ignored') app.toast(`Scan ignored: ${result.reason}`, 'error');
                await app.refreshNotifications();
              })}>Test scan</button>}
              <button className="btn btn-sm btn-danger" onClick={async () => {
                if (await run(() => api(`devices/${device.id}/mappings/${m.id}`, { method: 'DELETE' }), 'Link removed')) void data.reload();
              }}>Remove</button>
            </div>
          ) },
        ]} />
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api(`devices/${device.id}/mappings`, { method: 'POST', body: { staffId, deviceUserId: number } }), 'Linked')) {
            setStaffId(''); setNumber(''); void data.reload();
          }
        }}>
          <input aria-label="Device user number" className="input !w-40" placeholder="User number" required value={number} onChange={(e) => setNumber(e.target.value)} />
          <select aria-label="Staff member" className="input !w-48" required value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            <option value="">Choose staff…</option>
            {options.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <button className="btn btn-primary" disabled={busy}>Link</button>
        </form>
        {device.type === 'zkteco' && <button className="btn mt-3" onClick={() => run(() => api(`devices/${device.id}/sync`, { method: 'POST' }), 'Names will be sent when the device next checks in')}>Send staff names to device</button>}
      </Status>
    </Modal>
  );
}
