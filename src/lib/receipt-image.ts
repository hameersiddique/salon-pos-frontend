// Draws a receipt as a PNG picture, for sending to the customer on WhatsApp.
// Drawn straight onto a canvas (no screenshot of the page), so it looks the same on every device.
import type { Settings, Transaction } from '@/core/types';

/** Where the bill was made. A branch's own address and phone win over the salon's. */
export type ReceiptBranch = { name: string; address: string; phone: string } | null | undefined;

/** The lines under the salon's name: branch (when it has its own name), address, phone. */
export function branchLines(settings: Settings, branch: ReceiptBranch) {
  return {
    branchName: branch?.name && branch.name !== settings.salonName ? branch.name : '',
    address: branch?.address || settings.address,
    phone: branch?.phone || settings.phone,
  };
}

type Format = { money: (millis: number) => string; dateTime: (iso: string) => string };

const WIDTH = 720;
const PAD = 44;
const INNER = WIDTH - PAD * 2;
const FONT = '"Manrope Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const INK = '#111111';
const SOFT = '#5f6b6d';
const ACCENT = '#0f5e63';

type Style = { size?: number; bold?: boolean; color?: string };

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Splits text into lines that fit the width. Long words are broken. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      while (ctx.measureText(line).width > width && line.length > 1) {
        let cut = line.length - 1;
        while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) cut--;
        lines.push(line.slice(0, cut));
        line = line.slice(cut);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Lays the receipt out top to bottom. With draw = false it only measures, to size the canvas first. */
function layout(ctx: CanvasRenderingContext2D, tx: Transaction, settings: Settings, f: Format, logo: HTMLImageElement | null, draw: boolean) {
  let y = PAD;
  const font = ({ size = 24, bold = false }: Style) => { ctx.font = `${bold ? 700 : 500} ${size}px ${FONT}`; };
  const lineHeight = (size: number) => Math.round(size * 1.45);

  const center = (text: string, style: Style = {}) => {
    if (!text) return;
    font(style);
    for (const line of wrap(ctx, text, INNER)) {
      if (draw) { ctx.fillStyle = style.color ?? INK; ctx.textAlign = 'center'; ctx.fillText(line, WIDTH / 2, y + (style.size ?? 24)); }
      y += lineHeight(style.size ?? 24);
    }
  };
  const left = (text: string, style: Style = {}, indent = 0) => {
    if (!text) return;
    font(style);
    for (const line of wrap(ctx, text, INNER - indent)) {
      if (draw) { ctx.fillStyle = style.color ?? INK; ctx.textAlign = 'left'; ctx.fillText(line, PAD + indent, y + (style.size ?? 24)); }
      y += lineHeight(style.size ?? 24);
    }
  };
  const row = (label: string, value: string, style: Style = {}) => {
    const size = style.size ?? 24;
    font(style);
    const valueWidth = ctx.measureText(value).width;
    const lines = wrap(ctx, label, Math.max(120, INNER - valueWidth - 24));
    if (draw) {
      ctx.fillStyle = style.color ?? INK;
      ctx.textAlign = 'right';
      ctx.fillText(value, WIDTH - PAD, y + size);
      ctx.textAlign = 'left';
      lines.forEach((line, i) => ctx.fillText(line, PAD, y + size + i * lineHeight(size)));
    }
    y += lines.length * lineHeight(size);
  };
  const rule = () => {
    y += 14;
    if (draw) {
      ctx.strokeStyle = '#b9c2c3';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.moveTo(PAD, y);
      ctx.lineTo(WIDTH - PAD, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    y += 18;
  };
  const gap = (n: number) => { y += n; };
  /** The loyalty card: a row of circles, filled for each stamp. Wraps to more rows on long cards. */
  const stamps = (have: number, need: number) => {
    const d = 44, space = 12, perRow = Math.max(1, Math.floor((INNER + space) / (d + space)));
    for (let start = 0; start < need; start += perRow) {
      const count = Math.min(perRow, need - start);
      const x0 = (WIDTH - (count * d + (count - 1) * space)) / 2;
      for (let i = 0; i < count; i++) {
        if (!draw) continue;
        const filled = start + i < have;
        const cx = x0 + i * (d + space) + d / 2, cy = y + d / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, d / 2 - 2, 0, Math.PI * 2);
        ctx.fillStyle = filled ? ACCENT : '#ffffff';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = filled ? ACCENT : '#c9d2d3';
        ctx.stroke();
        if (filled) {
          ctx.beginPath();
          ctx.moveTo(cx - 9, cy + 1); ctx.lineTo(cx - 2, cy + 8); ctx.lineTo(cx + 10, cy - 7);
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        }
      }
      y += d + space;
    }
  };

  // The salon
  if (logo) {
    const h = Math.min(120, logo.height * (260 / Math.max(1, logo.width)));
    const w = logo.width * (h / Math.max(1, logo.height));
    if (draw) ctx.drawImage(logo, (WIDTH - w) / 2, y, w, h);
    y += h + 14;
  }
  const where = branchLines(settings, { name: tx.branchName, address: tx.branchAddress, phone: tx.branchPhone });
  center(settings.salonName, { size: 36, bold: true });
  if (where.branchName) center(where.branchName, { size: 26, bold: true });
  center(where.address, { size: 22, color: SOFT });
  center([where.phone, settings.email].filter(Boolean).join('  ·  '), { size: 22, color: SOFT });
  rule();

  // The bill
  row('Receipt', tx.receiptNo, { bold: true });
  left(f.dateTime(tx.createdAt), { size: 22, color: SOFT });
  gap(4);
  left(`Customer: ${tx.customerName}`);
  if (settings.receiptShowStaff) left(`Served by: ${tx.servedByName}`, { size: 22, color: SOFT });
  rule();

  for (const line of tx.lines) {
    row(`${line.quantity} × ${line.name}`, f.money(line.original));
    if (line.type === 'deal' && line.components.length) left(line.components.map((c) => c.name).join(', '), { size: 20, color: SOFT }, 28);
    if (line.dealDiscount > 0) row('Deal saving', `-${f.money(line.dealDiscount)}`, { size: 22, color: SOFT });
    gap(4);
  }
  rule();

  row('Original total', f.money(tx.subtotal));
  if (tx.dealDiscount > 0) row('Deal discount', `-${f.money(tx.dealDiscount)}`);
  if (tx.loyaltyDiscount > 0) row(`Loyalty reward: free ${tx.loyaltyRewardName ?? 'service'}`, `-${f.money(tx.loyaltyDiscount)}`, { color: '#1c7047' });
  if (tx.customerDiscount > 0) row(`Customer discount${tx.customerRuleName ? ` (${tx.customerRuleName})` : ''}`, `-${f.money(tx.customerDiscount)}`);
  if (tx.manualDiscount > 0) row('Manual discount', `-${f.money(tx.manualDiscount)}`);
  if (tx.tax > 0) row(`${settings.taxLabel} ${tx.taxRate / 100}%${tx.taxInclusive ? ' (included)' : ''}`, f.money(tx.tax));
  const saved = tx.subtotal - tx.total + (tx.taxInclusive ? 0 : tx.tax);
  rule();
  row('Total', f.money(tx.total), { size: 32, bold: true, color: ACCENT });
  if (saved > 0) left(`You saved ${f.money(saved)}`, { size: 22, bold: true, color: '#1c7047' });
  rule();

  const method = settings.paymentMethods.find((m) => m.code === tx.paymentMethod)?.name ?? tx.paymentMethod;
  row('Paid by', method);
  if (tx.amountReceived !== tx.total) row('Received', f.money(tx.amountReceived));
  if (tx.change > 0) row('Change', f.money(tx.change));
  if (tx.reference) row('Reference', tx.reference, { size: 22, color: SOFT });
  if (tx.refunded > 0) row('Refunded', f.money(tx.refunded), { bold: true });
  if (tx.status === 'cancelled') { gap(8); center('CANCELLED', { size: 32, bold: true, color: '#a3271d' }); }

  if (tx.loyalty && tx.status !== 'cancelled' && tx.loyalty.required <= 20) {
    rule();
    stamps(tx.loyalty.stamps, tx.loyalty.required);
    const full = tx.loyalty.stamps >= tx.loyalty.required;
    center(full ? 'Your next visit is free!' : `${tx.loyalty.stamps} of ${tx.loyalty.required} stamps. ${tx.loyalty.required - tx.loyalty.stamps} more for a free reward.`,
      { size: 22, bold: full, color: full ? '#1c7047' : SOFT });
  }

  if (settings.receiptFooter) { rule(); center(settings.receiptFooter, { size: 24, bold: true }); }
  return y + PAD;
}

/** The receipt as a PNG, 1080 pixels wide, so text stays sharp when zoomed on a phone. */
export async function receiptImage(tx: Transaction, settings: Settings, format: Format): Promise<Blob> {
  await document.fonts?.ready;
  const logo = settings.logo ? await loadImage(settings.logo) : null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw the receipt picture.');
  const height = layout(ctx, tx, settings, format, logo, false);
  const scale = 1.5;
  canvas.width = WIDTH * scale;
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale); // resizing the canvas cleared the earlier settings
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH, height);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(0, 0, WIDTH, 10);
  layout(ctx, tx, settings, format, logo, true);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the receipt picture.'))), 'image/png'));
}

/** The message sent with the picture, from the salon's template in Settings. */
export function receiptMessage(tx: Transaction, settings: Settings, money: (m: number) => string) {
  const values: Record<string, string> = {
    customer: tx.customerName, salon: settings.salonName, receipt: tx.receiptNo, total: money(tx.total),
  };
  return (settings.whatsappMessage || '').replace(/\{(customer|salon|receipt|total)\}/g, (_, key: string) => values[key]);
}

/** +923001234567 → 923001234567, for wa.me links. Customer numbers are saved in international form. */
export const whatsappDigits = (phone: string) => phone.replace(/\D/g, '');
