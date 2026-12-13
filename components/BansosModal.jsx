'use client';
import { useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Settings2, Trash2 } from 'lucide-react';
import { Modal } from './ui';

const norm = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase();

// Modal pilihan jenis Bansos. Dipakai di Rekap Data dan formulir (checklist persyaratan).
// - Semua petugas dapat memilih jenis bansos.
// - Admin & Penanggung Jawab (can_manage dari server) juga dapat menambah / mengurangi daftar pilihan lewat "Kelola daftar".
// onSave(list) harus mengembalikan true bila berhasil (modal ditutup) atau false bila gagal (modal tetap terbuka).
export default function BansosModal({ open, onClose, initial = [], onSave, name = '' }) {
  const [options, setOptions] = useState(null);   // null = sedang memuat
  const [canManage, setCanManage] = useState(false);
  const [manage, setManage] = useState(false);
  const [sel, setSel] = useState([]);
  const [newName, setNewName] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [optBusy, setOptBusy] = useState(false);
  const initialKey = JSON.stringify(initial || []);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    setSel(JSON.parse(initialKey)); setNewName(''); setErr(''); setManage(false); setOptions(null);
    fetch('/api/bansos-options')
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!alive) return;
        if (!ok) { setErr(j.error || 'Gagal memuat daftar Bansos.'); setOptions([]); return; }
        setOptions(j.options || []); setCanManage(!!j.can_manage);
      })
      .catch(() => { if (alive) { setErr('Tidak dapat terhubung ke server.'); setOptions([]); } });
    return () => { alive = false; };
  }, [open, initialKey]);

  // Daftar tampil = pilihan Admin + jenis yang sudah tersimpan di data ini tetapi sudah dihapus dari daftar (tetap bisa dilepas).
  const shown = useMemo(() => {
    const base = options || [];
    const legacy = [...new Set([...JSON.parse(initialKey), ...sel])].filter((x) => !base.includes(x));
    return [...base.map((v) => ({ v, legacy: false })), ...legacy.map((v) => ({ v, legacy: true }))];
  }, [options, sel, initialKey]);

  const ordered = (list) => shown.map((x) => x.v).filter((v) => list.includes(v));
  const dirty = JSON.stringify(ordered(sel)) !== JSON.stringify(ordered(JSON.parse(initialKey)));

  const toggle = (v) => { setErr(''); setSel((p) => (p.includes(v) ? p.filter((x) => x !== v) : [...p, v])); };

  async function saveOptions(next) {
    setOptBusy(true); setErr('');
    try {
      const r = await fetch('/api/bansos-options', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ options: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || 'Gagal menyimpan daftar Bansos.'); return null; }
      setOptions(j.options);
      return j.options;
    } catch { setErr('Tidak dapat terhubung ke server.'); return null; }
    finally { setOptBusy(false); }
  }
  async function addOption() {
    const n = norm(newName);
    if (!n) return;
    if ((options || []).includes(n)) { setErr(`"${n}" sudah ada dalam daftar.`); return; }
    if (await saveOptions([...(options || []), n])) setNewName('');
  }
  async function removeOption(v) {
    if (!window.confirm(`Hapus "${v}" dari daftar pilihan Bansos?\n\nData pendaftar yang sudah memilih jenis ini tidak berubah.`)) return;
    if (await saveOptions((options || []).filter((x) => x !== v))) setSel((p) => p.filter((x) => x !== v));
  }

  async function save() {
    const list = ordered(sel);
    if (!list.length) { setErr('Pilih minimal satu jenis Bansos.'); return false; }
    setSaving(true);
    try { return (await onSave(list)) !== false; }
    finally { setSaving(false); }
  }
  async function saveAndClose() { if (await save()) onClose?.(); }

  return (
    <Modal open={open} onClose={onClose} title="Pilih Jenis Bansos" dirty={dirty} onSave={save} busy={saving || optBusy}>
      <p className="text-sm text-slate-600">
        {name ? <><b>{name}</b> — </> : null}centang bansos yang diterima keluarga siswa.
      </p>

      {options === null ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="animate-spin" size={16} />Memuat daftar…</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {shown.length === 0 && <li className="rounded-xl border border-dashed border-slate-300 p-3 text-center text-sm text-slate-500">Belum ada jenis Bansos dalam daftar.</li>}
          {shown.map(({ v, legacy }) => (
            <li key={v} className="flex items-center gap-2">
              <label className="flex flex-1 cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-emerald-500">
                <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={sel.includes(v)} onChange={() => toggle(v)} />
                <span className="text-sm font-semibold text-slate-800">{v}</span>
                {legacy && <span className="text-[10px] font-semibold text-amber-700">(sudah tidak ada di daftar)</span>}
              </label>
              {manage && !legacy && (
                <button type="button" onClick={() => removeOption(v)} disabled={optBusy} title={`Hapus ${v} dari daftar`} aria-label={`Hapus ${v} dari daftar`}
                  className="btn-ghost !px-2.5 !py-2.5 !text-red-600 hover:!bg-red-50"><Trash2 size={15} /></button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && options !== null && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <button type="button" onClick={() => { setManage((m) => !m); setErr(''); }} className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Settings2 size={14} />{manage ? 'Selesai mengelola daftar' : 'Kelola daftar jenis Bansos'}
          </button>
          {manage && (
            <div className="mt-2">
              <div className="flex gap-2">
                <input className="input up" value={newName} maxLength={40} placeholder="Nama bansos baru, mis. PKH"
                  onChange={(e) => { setNewName(e.target.value); setErr(''); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }} />
                <button type="button" className="btn-primary shrink-0" onClick={addOption} disabled={optBusy || !norm(newName)}>
                  {optBusy ? <Loader2 className="animate-spin" size={15} /> : <Plus size={15} />}Tambah
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">Perubahan daftar langsung tersimpan dan berlaku untuk semua petugas.</p>
            </div>
          )}
        </div>
      )}

      {err && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">{err}</p>}

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" data-modal-close className="btn-ghost">Batal</button>
        <button type="button" className="btn-primary" onClick={saveAndClose} disabled={saving || optBusy || options === null}>
          {saving ? 'Menyimpan…' : 'Simpan'}
        </button>
      </div>
    </Modal>
  );
}
