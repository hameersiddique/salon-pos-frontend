'use client';
import { useState } from 'react';
import { passwordProblem } from '@/core/util';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { PageHeader, useAction } from '@/lib/ui';

export default function Account() {
  const app = useApp();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNext] = useState('');
  const { busy, run } = useAction();
  const problem = newPassword ? passwordProblem(newPassword) : null;

  return (
    <div className="max-w-md">
      <PageHeader title="My account" />
      <div className="panel mb-4 p-4">
        <div className="text-lg font-extrabold">{app.user!.name}</div>
        <div className="text-muted">{app.user!.email}</div>
        <div className="mt-1">{app.user!.isSuperAdmin ? 'Super admin: full access' : `${app.user!.permissions.length} permissions`}</div>
      </div>
      <form className="panel space-y-3 p-4" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => api('auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }), 'Password changed')) {
          setCurrent(''); setNext('');
        }
      }}>
        <h2>Change password</h2>
        <div><label className="label" htmlFor="cur">Current password</label><input id="cur" type="password" className="input" required autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrent(e.target.value)} /></div>
        <div>
          <label className="label" htmlFor="new">New password</label>
          <input id="new" type="password" className="input" required autoComplete="new-password" value={newPassword} onChange={(e) => setNext(e.target.value)} />
          {problem && <div className="mt-1 text-danger">{problem}</div>}
        </div>
        <button className="btn btn-primary" disabled={busy || !!problem}>Change password</button>
      </form>
    </div>
  );
}
