'use client';
import type { Quote, Settings, Transaction } from '@/core/types';
import { useApp } from './app';
import { branchLines, type ReceiptBranch } from './receipt-image';

function Row({ label, value, strong, sub }: { label: React.ReactNode; value: React.ReactNode; strong?: boolean; sub?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 ${strong ? 'text-[15px] font-bold' : ''} ${sub ? 'text-[#444]' : ''}`}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}
const Rule = () => <div className="my-2 border-t border-dashed border-[#999]" />;

export function ReceiptHeader({ settings, branch }: { settings: Settings; branch?: ReceiptBranch }) {
  const where = branchLines(settings, branch);
  return (
    <div className="text-center">
      {/* A data URL chosen in Settings; next/image adds nothing here */}
      {settings.logo && <img src={settings.logo} alt="" className="mx-auto mb-1 max-h-14 grayscale" />}
      <div className="text-[15px] font-bold">{settings.salonName}</div>
      {where.branchName && <div className="font-bold">{where.branchName}</div>}
      <div>{where.address}</div>
      {where.phone && <div>{where.phone}</div>}
      {settings.email && <div>{settings.email}</div>}
    </div>
  );
}

/** The money part of a bill. Each kind of discount has its own line, shown only when it saved something. */
export function Totals({ bill }: { bill: Quote }) {
  const { money, settings } = useApp();
  return (
    <>
      <Row label="Original total" value={money(bill.subtotal)} />
      {bill.dealDiscount > 0 && <Row label="Deal discount" value={`-${money(bill.dealDiscount)}`} />}
      {bill.loyaltyDiscount > 0 && <Row label={`Loyalty reward: free ${bill.loyaltyRewardName ?? 'service'}`} value={`-${money(bill.loyaltyDiscount)}`} />}
      {bill.customerDiscount > 0 && <Row label={<>Customer discount{bill.customerRuleName ? <span className="block text-[11px]">{bill.customerRuleName}</span> : null}</>} value={`-${money(bill.customerDiscount)}`} />}
      {bill.manualDiscount > 0 && <Row label="Manual discount" value={`-${money(bill.manualDiscount)}`} />}
      {bill.tax > 0 && <Row label={`${settings.taxLabel} ${bill.taxRate / 100}%${bill.taxInclusive ? ' (included)' : ''}`} value={money(bill.tax)} />}
      <Rule />
      <Row strong label="Total" value={money(bill.total)} />
    </>
  );
}

export function Receipt({ tx, width }: { tx: Transaction; width: 58 | 80 }) {
  const { money, dateTime, settings } = useApp();
  const method = settings.paymentMethods.find((m) => m.code === tx.paymentMethod)?.name ?? tx.paymentMethod;
  return (
    <div className="receipt px-2 py-3" style={{ width: width === 58 ? '52mm' : '74mm', fontSize: width === 58 ? 10.5 : 12 }}>
      <ReceiptHeader settings={settings} branch={{ name: tx.branchName, address: tx.branchAddress, phone: tx.branchPhone }} />
      <Rule />
      <Row label="Receipt" value={tx.receiptNo} />
      <div>{dateTime(tx.createdAt)}</div>
      <div>Customer: {tx.customerName}</div>
      {settings.receiptShowPhone && <div>{tx.customerPhone}</div>}
      {settings.receiptShowStaff && <div>Served by: {tx.servedByName}</div>}
      {settings.receiptShowStaff && tx.staffName !== tx.servedByName && <div>Billed by: {tx.staffName}</div>}
      <Rule />
      {tx.lines.map((l, i) => (
        <div key={i} className="mb-1">
          <Row label={`${l.quantity} x ${l.name}`} value={money(l.original)} />
          {l.type === 'deal' && <div className="pl-3 text-[11px]">{l.components.map((c) => c.name).join(', ')}</div>}
          {l.dealDiscount > 0 && <Row sub label="   Deal saving" value={`-${money(l.dealDiscount)}`} />}
        </div>
      ))}
      <Rule />
      <Totals bill={tx} />
      <Rule />
      <Row label="Paid by" value={method} />
      <Row label="Received" value={money(tx.amountReceived)} />
      {tx.change > 0 && <Row label="Change" value={money(tx.change)} />}
      {tx.reference && <Row label="Reference" value={tx.reference} />}
      {tx.refunded > 0 && <Row strong label="Refunded" value={money(tx.refunded)} />}
      {tx.status === 'cancelled' && <div className="mt-2 text-center text-[15px] font-bold">CANCELLED</div>}
      {tx.printCount > 1 && <div className="mt-1 text-center">Reprint</div>}
      {tx.loyalty && tx.status !== 'cancelled' && (
        <>
          <Rule />
          <div className="text-center">
            Loyalty stamps: {Math.min(tx.loyalty.stamps, tx.loyalty.required)} of {tx.loyalty.required}
            <div className="tracking-[0.2em]">{'●'.repeat(Math.min(tx.loyalty.stamps, tx.loyalty.required))}{'○'.repeat(Math.max(0, tx.loyalty.required - tx.loyalty.stamps))}</div>
            {tx.loyalty.stamps >= tx.loyalty.required && <div className="font-bold">Your next visit is free!</div>}
          </div>
        </>
      )}
      <Rule />
      <div className="text-center">{settings.receiptFooter}</div>
    </div>
  );
}
