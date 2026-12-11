'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AlertTriangle, Loader2, Save, Trash2 } from 'lucide-react';

const UnsavedChangesContext = createContext(null);

export function useUnsavedChanges(id, { dirty = false, save, discard, label = 'Perubahan' } = {}) {
  const context = useContext(UnsavedChangesContext);
  const entryRef = useRef({ dirty, save, discard, label });
  entryRef.current = { dirty, save, discard, label };

  useEffect(() => {
    if (!context || !id) return undefined;
    context.register(id, entryRef);
    context.setDirty(id, !!entryRef.current.dirty);
    return () => context.unregister(id);
  }, [context, id]);

  useEffect(() => {
    if (context && id) context.setDirty(id, !!dirty);
  }, [context, id, dirty]);
}

export function useUnsavedAction() {
  const context = useContext(UnsavedChangesContext);
  return context?.runGuardedAction || ((action) => action());
}

export default function UnsavedChangesProvider({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const entriesRef = useRef(new Map());
  const pendingRef = useRef(null);
  const currentUrlRef = useRef(null);
  const bypassPopRef = useRef(false);
  const [revision, setRevision] = useState(0);
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const register = useCallback((id, ref) => {
    entriesRef.current.set(id, { ref, dirty: !!ref.current.dirty });
    setRevision((v) => v + 1);
  }, []);
  const unregister = useCallback((id) => {
    if (entriesRef.current.delete(id)) setRevision((v) => v + 1);
  }, []);
  const setDirty = useCallback((id, dirty) => {
    const record = entriesRef.current.get(id);
    if (!record || record.dirty === dirty) return;
    record.dirty = dirty;
    setRevision((v) => v + 1);
  }, []);

  const dirtyEntries = useCallback(() => [...entriesRef.current.values()]
    .filter((record) => record.dirty)
    .map((record) => ({ ...record.ref.current, dirty: record.dirty })), []);
  const hasDirty = useMemo(() => dirtyEntries().length > 0, [dirtyEntries, revision]);

  useEffect(() => {
    if (typeof window !== 'undefined') currentUrlRef.current = window.location.href;
  }, [pathname]);

  const runGuardedAction = useCallback((action) => {
    if (!dirtyEntries().length) {
      try { return Promise.resolve(action?.()).then(() => true).catch(() => false); }
      catch { return Promise.resolve(false); }
    }
    if (pendingRef.current) return Promise.resolve(false);
    return new Promise((resolve) => {
      pendingRef.current = { action, resolve };
      setError('');
      setDialog(true);
    });
  }, [dirtyEntries]);

  const finishAction = useCallback(async (choice) => {
    const pending = pendingRef.current;
    if (!pending || busy) return;
    setBusy(true);
    setError('');
    try {
      const entries = dirtyEntries();
      if (choice === 'save') {
        for (const entry of entries) {
          if (typeof entry.save !== 'function') {
            setError(`${entry.label || 'Perubahan'} belum memiliki proses penyimpanan.`);
            setBusy(false);
            return;
          }
          const ok = await entry.save();
          if (ok === false) {
            setError(`Gagal menyimpan ${String(entry.label || 'perubahan').toLowerCase()}. Periksa pesan kesalahan pada halaman.`);
            setBusy(false);
            return;
          }
        }
      } else if (choice === 'discard') {
        for (const entry of entries) {
          if (typeof entry.discard === 'function') await entry.discard();
        }
      } else {
        return;
      }

      // Jalankan aksi tujuan lebih dahulu. Jika aksi gagal, dialog tetap terbuka
      // agar pengguna tidak kehilangan kesempatan melanjutkan tanpa mengulang isian.
      await pending.action?.();
      pendingRef.current = null;
      setDialog(false);
      pending.resolve?.(true);
    } catch (e) {
      setError(e?.message || 'Terjadi kesalahan saat memproses perubahan.');
    } finally {
      setBusy(false);
    }
  }, [busy, dirtyEntries]);

  useEffect(() => {
    currentUrlRef.current = window.location.href;

    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!target || target.hasAttribute('download') || target.target === '_blank' || target.target === '_self' && target.dataset.allowDefault === 'true') return;
      const href = target.getAttribute('href');
      if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return;
      let destination;
      try { destination = new URL(href, window.location.href); } catch { return; }
      if (destination.origin !== window.location.origin) return;
      if (destination.href === window.location.href) return;
      if (destination.pathname === window.location.pathname && destination.search === window.location.search) return;
      if (!dirtyEntries().length) { currentUrlRef.current = destination.href; return; }

      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      const next = `${destination.pathname}${destination.search}${destination.hash}`;
      runGuardedAction(() => router.push(next));
    };

    const onPopState = (event) => {
      if (bypassPopRef.current) {
        bypassPopRef.current = false;
        currentUrlRef.current = window.location.href;
        return;
      }
      if (!dirtyEntries().length) {
        currentUrlRef.current = window.location.href;
        return;
      }
      const restore = currentUrlRef.current || window.location.href;
      window.history.pushState({ __unsavedRestore: true }, '', restore);
      event.stopImmediatePropagation?.();
      runGuardedAction(() => {
        bypassPopRef.current = true;
        window.history.back();
      });
    };

    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPopState, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPopState, true);
    };
  }, [dirtyEntries, router, runGuardedAction]);

  // Browser membatasi UI kustom saat tab ditutup/refresh. Gunakan peringatan native sebagai perlindungan terakhir.
  useEffect(() => {
    if (!hasDirty) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [hasDirty]);

  const value = useMemo(() => ({ register, unregister, setDirty, runGuardedAction }), [register, unregister, setDirty, runGuardedAction]);

  return (
    <UnsavedChangesContext.Provider value={value}>
      {children}
      {dialog && (
        <div className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4" role="presentation">
          <section className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="unsaved-title">
            <div className="flex items-start gap-3 border-b border-amber-100 bg-amber-50 p-5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><AlertTriangle size={21} /></span>
              <div>
                <h2 id="unsaved-title" className="font-heading text-lg font-extrabold text-slate-900">Perubahan belum disimpan</h2>
                <p className="mt-1 text-sm text-slate-600">Ada perubahan yang belum tersimpan. Simpan terlebih dahulu sebelum melanjutkan?</p>
              </div>
            </div>
            <div className="space-y-2 p-5">
              {dirtyEntries().map((entry, index) => <div key={`${entry.label}-${index}`} className="flex items-center gap-2 text-xs font-semibold text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />{entry.label || 'Perubahan'}</div>)}
              {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">{error}</p>}
              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" className="btn-ghost justify-center" onClick={() => { pendingRef.current?.resolve?.(false); pendingRef.current = null; setDialog(false); setError(''); }} disabled={busy}>Batal</button>
                <button type="button" className="btn-ghost justify-center !text-red-700" onClick={() => finishAction('discard')} disabled={busy}><Trash2 size={15} />Jangan Simpan</button>
                <button type="button" className="btn-primary justify-center" onClick={() => finishAction('save')} disabled={busy}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}Simpan &amp; Lanjutkan</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </UnsavedChangesContext.Provider>
  );
}
