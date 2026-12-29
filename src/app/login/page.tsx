'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';

export default function Login() {
  const app = useApp();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (e: string, p: string) => {
    setBusy(true);
    setError('');
    try {
      await api('auth/login', { method: 'POST', body: { email: e, password: p } });
      await app.loadSession();
      router.replace('/');
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-ink p-4">
      <form className="receipt-paper w-full max-w-sm" onSubmit={(e) => { e.preventDefault(); void signIn(email, password); }}>
        <div className="rounded-t-lg bg-white p-6">
          <h1 className="mb-1">Salon Desk</h1>
          <p className="hint mb-5">Sign in to bill customers and run the salon.</p>
          {error && <div role="alert" className="mb-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">{error}</div>}
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" required autoComplete="username" className="input mb-3" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" required autoComplete="current-password" className="input mb-5" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button className="btn btn-primary w-full" disabled={busy}>Sign in</button>
          {app.demo && (
            <div className="mt-5 border-t border-dashed border-line pt-4">
              <p className="hint mb-2">Demo mode. Try either account:</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm flex-1" disabled={busy} onClick={() => signIn('admin@salon.local', 'Admin@12345')}>Super admin</button>
                <button type="button" className="btn btn-sm flex-1" disabled={busy} onClick={() => signIn('reception@salon.local', 'Staff@12345')}>Reception staff</button>
              </div>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
