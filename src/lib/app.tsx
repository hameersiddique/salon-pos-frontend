'use client';
// Session, settings, toasts and notifications, shared by every screen.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '@/core/defaults';
import { formatMoney } from '@/core/money';
import { can as allowed } from '@/core/permissions';
import type { Notification, SessionUser, Settings } from '@/core/types';
import { dayKey, zonedParts } from '@/core/util';
import { api, setDemoMode } from './api';

type Toast = { id: number; title: string; body?: string; tone: 'ok' | 'error' | 'info' };

type App = {
  demo: boolean; user: SessionUser | null; settings: Settings; ready: boolean;
  setUser: (u: SessionUser | null) => void; loadSession: () => Promise<SessionUser | null>;
  reloadSettings: () => Promise<void>;
  can: (permission: string) => boolean;
  money: (millis: number) => string;
  date: (iso: string) => string; dateTime: (iso: string) => string; time: (iso: string) => string;
  today: () => string;
  toast: (title: string, tone?: Toast['tone'], body?: string) => void;
  notifications: { items: Notification[]; unread: number }; refreshNotifications: () => Promise<void>;
  markRead: () => Promise<void>;
};

const Context = createContext<App>(null as unknown as App);
export const useApp = () => useContext(Context);

export function AppProvider({ demo, children }: { demo: boolean; children: React.ReactNode }) {
  setDemoMode(demo);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifications, setNotifications] = useState<App['notifications']>({ items: [], unread: 0 });
  const seen = useRef<Set<string> | null>(null);
  const tray = useRef<HTMLDivElement>(null);

  // A popover sits in the browser's top layer, so messages stay visible above open dialogs.
  useEffect(() => {
    const el = tray.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);

  const toast = useCallback((title: string, tone: Toast['tone'] = 'ok', body?: string) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-3), { id, title, body, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 6000);
  }, []);

  const reloadSettings = useCallback(async () => {
    setSettings(await api<Settings>('settings'));
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const { user } = await api<{ user: SessionUser }>('auth/me');
      await reloadSettings();
      setUser(user);
      return user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setReady(true);
    }
  }, [reloadSettings]);

  useEffect(() => { void loadSession(); }, [loadSession]);

  const refreshNotifications = useCallback(async () => {
    try {
      const data = await api<App['notifications']>('notifications');
      // Attendance events pop up on whichever screen is open.
      if (seen.current) {
        data.items.filter((n) => !seen.current!.has(n.id) && (n.type === 'attendance' || n.type === 'device'))
          .slice(0, 3).reverse().forEach((n) => toast(n.title, 'info', n.body));
      }
      seen.current = new Set(data.items.map((n) => n.id));
      setNotifications(data);
    } catch { /* offline or signed out: the next poll retries */ }
  }, [toast]);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) { seen.current = null; return; }
    void refreshNotifications();
    const poll = setInterval(refreshNotifications, demo ? 4000 : 20000);
    let stream: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const connect = () => {
      stream = new EventSource('/api/v1/notifications/stream');
      stream.onmessage = () => void refreshNotifications();
      stream.onerror = () => {
        // An expired session closes the stream for good: refresh (by polling once), then reconnect.
        if (stopped || stream?.readyState !== EventSource.CLOSED) return;
        clearTimeout(retry);
        retry = setTimeout(() => void refreshNotifications().then(() => { if (!stopped) connect(); }), 5000);
      };
    };
    if (!demo) connect();
    return () => { stopped = true; clearInterval(poll); clearTimeout(retry); stream?.close(); };
  }, [userId, demo, refreshNotifications]);

  const tz = settings.timezone;
  const value: App = {
    demo, user, settings, ready, setUser, loadSession, reloadSettings, toast, notifications, refreshNotifications,
    can: (p) => allowed(user, p),
    money: (m) => formatMoney(m, settings.currency, settings.precision),
    date: (iso) => new Date(iso).toLocaleDateString('en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' }),
    dateTime: (iso) => new Date(iso).toLocaleString('en-GB', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    time: (iso) => zonedParts(iso, tz).time,
    today: () => dayKey(new Date(), tz),
    markRead: async () => { await api('notifications/read', { method: 'POST' }); await refreshNotifications(); },
  };

  return (
    <Context.Provider value={value}>
      {children}
      <div ref={tray} popover="manual" aria-live="polite" className="toast-tray no-print">
        <div className="flex flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} className={`panel border-l-4 px-4 py-3 shadow-lg ${t.tone === 'error' ? 'border-l-danger' : t.tone === 'info' ? 'border-l-brass' : 'border-l-ok'}`}>
            <div className="font-bold">{t.title}</div>
            {t.body && <div className="hint">{t.body}</div>}
          </div>
        ))}
        </div>
      </div>
    </Context.Provider>
  );
}
