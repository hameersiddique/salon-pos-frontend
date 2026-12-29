'use client';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Transaction } from '@/core/types';
import { api } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Receipt } from '@/lib/receipt';
import { WhatsAppButton } from '@/lib/whatsapp';
import { Status, useAction, useLoad } from '@/lib/ui';

export default function ReceiptPage() {
  const app = useApp();
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [width, setWidth] = useState<58 | 80 | null>(null);
  const { busy, run } = useAction();
  const userId = app.user?.id;
  const tx = useLoad(() => (userId ? api<Transaction>(`transactions/${id}`) : new Promise<Transaction>(() => {})), [id, userId]);
  const size = width ?? app.settings.receiptWidth;

  useEffect(() => { if (app.ready && !app.user) router.replace('/login'); }, [app.ready, app.user, router]);

  return (
    <div className="flex flex-col items-center gap-4 p-4 print:p-0">
      <div className="no-print flex flex-wrap justify-center gap-2">
        <button className="btn" onClick={() => router.back()}>Back</button>
        <select aria-label="Paper width" className="input !w-auto" value={size} onChange={(e) => setWidth(Number(e.target.value) as 58 | 80)}>
          <option value={80}>80 mm paper</option>
          <option value={58}>58 mm paper</option>
        </select>
        {app.can('receipts.print') && (
          <button className="btn btn-primary" disabled={!tx.data || busy} onClick={() => run(async () => {
            await api(`transactions/${id}/print`, { method: 'POST' }); // logged in receipt history
            await tx.reload();
            setTimeout(() => window.print(), 150);
          })}>Print receipt</button>
        )}
        {app.can('receipts.print') && tx.data && <WhatsAppButton tx={tx.data} primary={false} onSent={() => void tx.reload()} />}
      </div>
      <Status loading={!tx.data && !tx.error} error={tx.error}>
        {tx.data && <div className="receipt-paper"><Receipt tx={tx.data} width={size} /></div>}
      </Status>
    </div>
  );
}
