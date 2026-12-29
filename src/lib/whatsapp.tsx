'use client';
// Sends a receipt picture to the customer with the free WhatsApp (no business account).
// The portal cannot send by itself: it copies or shares the picture and opens the customer's chat, and the person at
// the counter presses send.
import { Copy, Download, MessageCircle, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Transaction } from '@/core/types';
import { api } from './api';
import { useApp } from './app';
import { receiptImage, receiptMessage, whatsappDigits } from './receipt-image';
import { Modal } from './ui';

export function WhatsAppButton({ tx, primary = true, onSent }: { tx: Transaction; primary?: boolean; onSent?: (sentCount: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`btn ${primary ? 'btn-primary' : ''}`} onClick={() => setOpen(true)}>
        <MessageCircle size={16} aria-hidden="true" /> Send on WhatsApp
      </button>
      {open && <WhatsAppModal tx={tx} onClose={() => setOpen(false)} onSent={onSent} />}
    </>
  );
}

function WhatsAppModal({ tx, onClose, onSent }: { tx: Transaction; onClose: () => void; onSent?: (sentCount: number) => void }) {
  const app = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [step, setStep] = useState<'ready' | 'copied' | 'shared' | 'saved'>('ready');

  const digits = whatsappDigits(tx.customerPhone);
  const message = receiptMessage(tx, app.settings, app.money);
  const chat = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const canShare = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });
  const canCopy = typeof window !== 'undefined' && !!navigator.clipboard?.write && 'ClipboardItem' in window;

  // money and dateTime are new functions on every render; the picture depends only on the bill and the settings.
  const format = useRef({ money: app.money, dateTime: app.dateTime });
  format.current = { money: app.money, dateTime: app.dateTime };
  useEffect(() => {
    let url = '';
    receiptImage(tx, app.settings, format.current)
      .then((blob) => {
        setFile(new File([blob], `${tx.receiptNo}.png`, { type: 'image/png' }));
        url = URL.createObjectURL(blob);
        setPreview(url);
      })
      .catch((e: Error) => setError(e.message));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [tx, app.settings]);

  /** Kept in the receipt's history. Failing to record must not get in the way of sending. */
  const record = () => {
    api<{ sentCount: number }>(`transactions/${tx.id}/whatsapp`, { method: 'POST' })
      .then((r) => onSent?.(r.sentCount)).catch(() => {});
  };

  const copyAndOpen = async () => {
    if (!file) return;
    setError('');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': file })]);
    } catch {
      setError('The browser did not allow copying the picture. Use "Save picture" and attach it in the chat instead.');
      return;
    }
    setStep('copied');
    record();
    const win = window.open(chat, '_blank', 'noopener');
    if (!win) setError('The browser blocked the new tab. Use "Open the chat" below.');
  };

  const share = async () => {
    if (!file) return;
    setError('');
    try {
      await navigator.share({ files: [file], text: message });
      setStep('shared');
      record();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('Sharing did not work. Use "Save picture" and attach it in the chat instead.');
    }
  };

  const save = () => {
    if (!file || !preview) return;
    const a = document.createElement('a');
    a.href = preview;
    a.download = file.name;
    a.click();
    setStep('saved');
    record();
  };

  if (!digits) {
    return (
      <Modal title="Send receipt on WhatsApp" onClose={onClose}>
        <p>{tx.customerName} has no phone number saved. Add it on the customer&apos;s page, then send the receipt.</p>
        <div className="mt-4 flex justify-end"><button className="btn" onClick={onClose}>Close</button></div>
      </Modal>
    );
  }

  return (
    <Modal title={`Send receipt to ${tx.customerName}`} onClose={onClose}>
      <p className="hint mb-3">To {tx.customerPhone}{tx.sentCount > 0 ? ` · sent ${tx.sentCount} ${tx.sentCount === 1 ? 'time' : 'times'} before` : ''}</p>
      <div className="mb-4 flex max-h-[45vh] justify-center overflow-y-auto rounded-md border border-line bg-porcelain p-2">
        {/* A blob URL made just above; next/image adds nothing here */}
        {preview ? <img src={preview} alt={`Receipt ${tx.receiptNo}`} className="w-64 shadow" /> : !error && <p className="p-6 text-muted">Making the picture…</p>}
      </div>

      <div className="flex flex-col gap-2">
        {touch && canShare && (
          <button className="btn btn-primary" onClick={share}><Share2 size={16} aria-hidden="true" /> Share picture to WhatsApp</button>
        )}
        {canCopy && (
          <button className={`btn ${touch && canShare ? '' : 'btn-primary'}`} disabled={!file} onClick={copyAndOpen}>
            <Copy size={16} aria-hidden="true" /> Copy picture and open the chat
          </button>
        )}
        {!touch && canShare && <button className="btn" onClick={share}><Share2 size={16} aria-hidden="true" /> Share picture…</button>}
        <div className="flex flex-wrap gap-2">
          <a className="btn flex-1" href={chat} target="_blank" rel="noopener"><MessageCircle size={16} aria-hidden="true" /> Open the chat</a>
          <button className="btn flex-1" disabled={!file} onClick={save}><Download size={16} aria-hidden="true" /> Save picture</button>
        </div>
      </div>

      <div className="mt-4 rounded-md bg-porcelain p-3 text-[13px]" role="status">
        {step === 'copied' && <><strong>Picture copied.</strong> In the WhatsApp chat that opened, paste it (Ctrl+V, or ⌘V on a Mac) and press send.</>}
        {step === 'shared' && <><strong>Shared.</strong> Check that it went to {tx.customerName} in WhatsApp.</>}
        {step === 'saved' && <><strong>Picture saved.</strong> Open the chat, tap the attach button, choose the picture and send.</>}
        {step === 'ready' && (touch
          ? <>Tap <strong>Share picture to WhatsApp</strong> and pick {tx.customerName}. If they are not in your contacts, use <strong>Open the chat</strong> and attach the saved picture.</>
          : <>Uses WhatsApp on this computer (the app or web.whatsapp.com), signed in with the salon&apos;s number.</>)}
      </div>
      {error && <div role="alert" className="mt-3 rounded-md bg-[#f8e5e3] px-3 py-2 text-danger">{error}</div>}
      <div className="mt-4 flex justify-end"><button className="btn" onClick={onClose}>Done</button></div>
    </Modal>
  );
}
