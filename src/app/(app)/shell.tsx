'use client';
import { Bell, LogOut, Menu, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { NAV } from '@/lib/nav';

export default function Shell({ children }: { children: React.ReactNode }) {
  const app = useApp();
  const path = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [bell, setBell] = useState(false);

  useEffect(() => { if (app.ready && !app.user) router.replace('/login'); }, [app.ready, app.user, router]);
  useEffect(() => { setMenu(false); setBell(false); }, [path]);

  if (!app.ready || !app.user) return <div className="p-8 text-muted">Loading…</div>;

  const items = NAV.filter((n) => n.any.some(app.can));
  const current = NAV.find((n) => path === n.href || path.startsWith(n.href + '/'));
  const blocked = current && !current.any.some(app.can);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr] print:block">
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-[232px] overflow-y-auto bg-ink text-white lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menu ? '' : '-translate-x-full'}`}>
        <div className="px-4 py-4 text-[17px] font-extrabold leading-tight">{app.settings.salonName}</div>
        <nav aria-label="Main" className="pb-4">
          {items.map(({ href, label, icon: Icon }) => {
            const active = current?.href === href;
            return (
              <Link key={href} href={href} aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 border-l-[3px] px-4 py-2 font-semibold ${active ? 'border-[#e0a94a] bg-white/10' : 'border-transparent text-white/75 hover:bg-white/5 hover:text-white'}`}>
                <Icon size={17} aria-hidden /> {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      {menu && <button aria-label="Close menu" className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="min-w-0">
        {app.demo && (
          <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#f8eedb] px-4 py-1.5 text-brass">
            <span className="font-semibold">Demo mode: sample data saved only in this browser. Do not enter real customer details.</span>
            <button className="underline" onClick={async () => { (await import('@/demo/server')).resetDemo(); location.assign('/login'); }}>Reset sample data</button>
          </div>
        )}
        <header className="no-print flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-2">
          <button className="btn btn-sm lg:invisible" aria-label="Open menu" onClick={() => setMenu(true)}><Menu size={18} /></button>
          <div className="relative flex items-center gap-2">
            <button className="btn btn-sm relative" aria-label={`Notifications, ${app.notifications.unread} unread`} aria-expanded={bell}
              onClick={() => { setBell(!bell); if (!bell && app.notifications.unread) void app.markRead(); }}>
              <Bell size={17} />
              {app.notifications.unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-4 rounded-full bg-danger px-1 text-[10px] leading-4 text-white">{app.notifications.unread}</span>}
            </button>
            <Link href="/account" className="btn btn-sm"><UserRound size={16} /> <span className="max-sm:sr-only">{app.user.name}</span></Link>
            <button className="btn btn-sm" aria-label="Sign out" onClick={async () => {
              await api('auth/logout', { method: 'POST' }).catch(() => {});
              app.setUser(null);
              router.replace('/login');
            }}><LogOut size={16} /></button>
            {bell && (
              <div className="panel absolute right-0 top-10 z-50 max-h-96 w-80 overflow-y-auto shadow-xl">
                {app.notifications.items.length === 0 && <div className="p-4 text-muted">No notifications yet.</div>}
                {app.notifications.items.map((n) => (
                  <div key={n.id} className="border-b border-line px-3 py-2 last:border-0">
                    <div className="font-bold">{n.title}</div>
                    <div className="hint">{n.body}</div>
                    <div className="hint">{app.dateTime(n.createdAt)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </header>
        <main className="p-4 lg:p-6 print:p-0">
          {blocked ? <div className="panel p-6">You do not have access to this page. Ask the administrator if you need it.</div> : children}
        </main>
      </div>
    </div>
  );
}
