'use client';
import { Check } from 'lucide-react';

/** The stamp card as circles: filled for each stamp collected. Long cards show a count instead. */
export function StampCard({ stamps, required, size = 'md' }: { stamps: number; required: number; size?: 'sm' | 'md' }) {
  const label = `${stamps} of ${required} stamps`;
  if (required > 20) return <span className="font-bold">{label}</span>;
  const dot = size === 'sm' ? 'size-4' : 'size-6';
  return (
    <span className="inline-flex flex-wrap items-center gap-1" role="img" aria-label={label} title={label}>
      {Array.from({ length: required }, (_, i) => (
        <span key={i} className={`${dot} inline-grid place-items-center rounded-full border-2 ${i < stamps ? 'border-petrol bg-petrol text-white' : 'border-line bg-white'}`}>
          {i < stamps && <Check size={size === 'sm' ? 10 : 14} strokeWidth={3} aria-hidden="true" />}
        </span>
      ))}
      {stamps > required && <span className="ml-1 font-bold">+{stamps - required}</span>}
    </span>
  );
}
