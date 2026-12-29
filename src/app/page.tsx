'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useApp } from '@/lib/app';
import { NAV } from '@/lib/nav';

export default function Home() {
  const { ready, user, can } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    router.replace(user ? NAV.find((n) => n.any.some(can))?.href ?? '/account' : '/login');
  }, [ready, user, can, router]);
  return <div className="p-8 text-muted">Loading…</div>;
}
