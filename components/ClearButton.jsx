'use client';
import { X } from 'lucide-react';

// Tombol silang di dalam kolom pencarian (pojok kanan). Hanya muncul saat kolom terisi.
// Letakkan di dalam wrapper `relative` yang berisi <input>; input diberi padding kanan (!pr-9).
export default function ClearButton({ show, onClear, label = 'Kosongkan pencarian', ...rest }) {
  if (!show) return null;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(e) => {
        const input = e.currentTarget.parentElement?.querySelector('input');
        onClear();
        input?.focus();
      }}
      className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
      {...rest}
    >
      <X size={15} />
    </button>
  );
}
