'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { Transaction } from '@/core/types';
import { api } from './api';
import { useApp } from './app';
import { Totals } from './receipt';
import { WhatsAppButton } from './whatsapp';
import { Badge, FormModal, Modal, type Column } from './ui';

export function StatusBadge({ status }: { status: Transaction['status'] }) {
  const tone = status === 'completed' ? 'ok' : status === 'cancelled' ? 'danger' : 'warn';
  return <Badge tone={tone}>{status.replace('_', ' ')}</Badge>;
}

export function useTransactionColumns(withCustomer = true): Column<Transaction>[] {
  const { money, dateTime, settings, user, currentBranch } = useApp();
  // Which branch, when looking at more than one.
  const showBranch = (user?.branches.length ?? 0) > 1 && !currentBranch;
  return [
    { header: 'Receipt', cell: (t) => <><div className="font-bold">{t.receiptNo}</div><div className="hint">{t.number}</div></> },
    { header: 'Date', cell: (t) => dateTime(t.createdAt) },
    ...(showBranch ? [{ header: 'Branch', cell: (t: Transaction) => t.branchName }] : []),
    ...(withCustomer ? [{ header: 'Customer', cell: (t: Transaction) => <>{t.customerName}<div className="hint">{t.customerPhone}</div></> }] : []),
    { header: 'Services and deals', cell: (t) => t.lines.map((l) => `${l.name}${l.quantity > 1 ? ` x${l.quantity}` : ''}`).join(', ') },
    { header: 'Original', num: true, cell: (t) => money(t.subtotal) },
    { header: 'Deal discount', num: true, cell: (t) => money(t.dealDiscount) },
    { header: 'Loyalty reward', num: true, cell: (t) => (t.loyaltyDiscount > 0
      ? <>{money(t.loyaltyDiscount)}<div className="hint">Free {t.loyaltyRewardName ?? 'service'}</div></>
      : money(0)) },
    { header: 'Customer discount', num: true, cell: (t) => money(t.customerDiscount + t.manualDiscount) },
    { header: 'Final', num: true, cell: (t) => <strong>{money(t.total)}</strong> },
    { header: 'Payment', cell: (t) => settings.paymentMethods.find((m) => m.code === t.paymentMethod)?.name ?? t.paymentMethod },
    { header: 'Served by', cell: (t) => <>{t.servedByName}{t.staffName !== t.servedByName && <div className="hint">Billed by {t.staffName}</div>}</> },
    { header: 'Status', cell: (t) => <StatusBadge status={t.status} /> },
  ];
}

export function TransactionModal({ tx: initial, onClose, onChanged }: { tx: Transaction; onClose: () => void; onChanged?: () => void }) {
  const app = useApp();
  const [tx, setTx] = useState(initial);
  const [action, setAction] = useState<'refund' | 'cancel' | null>(null);
  const changed = (next: Transaction) => { setTx(next); onChanged?.(); };
  const remaining = tx.total - tx.refunded;

  return (
    <Modal title={`${tx.receiptNo} (${tx.number})`} onClose={onClose}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge status={tx.status} />
        <span>{(app.user?.branches.length ?? 0) > 1 && `${tx.branchName}, `}{app.dateTime(tx.createdAt)}, {tx.customerName} ({tx.customerPhone}), served by {tx.servedByName}{tx.staffName !== tx.servedByName && `, billed by ${tx.staffName}`}</span>
      </div>
      {tx.lines.map((l, i) => (
        <div key={i} className="flex justify-between border-b border-line py-1">
          <span>{l.quantity} x {l.name}{l.type === 'deal' && <span className="hint block">{l.components.map((c) => c.name).join(', ')}</span>}</span>
          <span className="tabular-nums">{app.money(l.original)}</span>
        </div>
      ))}
      <div className="my-3"><Totals bill={tx} /></div>
      {tx.manualReason && <p className="hint">Manual discount reason: {tx.manualReason}</p>}
      {tx.cancelReason && <p className="hint">Cancelled: {tx.cancelReason}</p>}
      {tx.sentCount > 0 && <p className="hint">Receipt sent on WhatsApp {tx.sentCount} {tx.sentCount === 1 ? 'time' : 'times'}.</p>}
      {tx.refunds.map((r) => (
        <p key={r.id} className="hint">Refunded {app.money(r.amount)} by {r.byName} on {app.dateTime(r.createdAt)}: {r.reason}</p>
      ))}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {app.can('transactions.refund') && tx.status === 'completed' && <button className="btn btn-danger" onClick={() => setAction('cancel')}>Cancel sale</button>}
        {app.can('transactions.refund') && tx.status !== 'cancelled' && remaining > 0 && <button className="btn btn-danger" onClick={() => setAction('refund')}>Refund</button>}
        <Link className="btn" href={`/receipt/${tx.id}`}>{app.can('receipts.print') ? 'View and print receipt' : 'View receipt'}</Link>
        {app.can('receipts.print') && <WhatsAppButton tx={tx} onSent={(sentCount) => setTx((t) => ({ ...t, sentCount }))} />}
      </div>
      {action === 'refund' && (
        <FormModal title={`Refund ${tx.receiptNo}`} submitLabel="Refund" done="Refund recorded" onClose={() => setAction(null)} initial={{ amount: remaining }}
          fields={[{ key: 'amount', label: `Amount (${app.settings.currency})`, type: 'money', required: true, full: true }, { key: 'reason', label: 'Reason', type: 'textarea', required: true }]}
          onSubmit={async (body) => changed(await api<Transaction>(`transactions/${tx.id}/refund`, { method: 'POST', body }))} />
      )}
      {action === 'cancel' && (
        <FormModal title={`Cancel ${tx.receiptNo}`} submitLabel="Cancel this sale" done="Sale cancelled" onClose={() => setAction(null)} initial={{}}
          fields={[{ key: 'reason', label: 'Reason', type: 'textarea', required: true }]}
          onSubmit={async (body) => changed(await api<Transaction>(`transactions/${tx.id}/cancel`, { method: 'POST', body }))} />
      )}
    </Modal>
  );
}
