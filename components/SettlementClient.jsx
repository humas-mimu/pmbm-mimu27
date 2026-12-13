'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Ban, CheckCircle2, Eye, Loader2, Printer, RefreshCw, Search, Wallet, X, ArrowLeft, Check } from 'lucide-react';
import SettlementSheet from './SettlementSheet';
import ClearButton from './ClearButton';
import { Modal } from './ui';
import { useUnsavedChanges } from './UnsavedChangesProvider';
import { formatRupiah } from '@/lib/pricing';
import { saveReturnState, takeReturnState } from '@/lib/returnState';

function Status({ value }) {
  const map = {
    LUNAS: 'bg-emerald-100 text-emerald-800',
    BELUM_LUNAS: 'bg-amber-100 text-amber-800',
    BELUM_BAYAR: 'bg-slate-100 text-slate-700',
    HARGA_BELUM_LENGKAP: 'bg-red-100 text-red-700',
  };
  const label = { LUNAS: 'LUNAS', BELUM_LUNAS: 'BELUM LUNAS', BELUM_BAYAR: 'BELUM BAYAR', HARGA_BELUM_LENGKAP: 'HARGA BELUM LENGKAP' }[value] || value;
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-extrabold ${map[value] || map.BELUM_BAYAR}`}>{label}</span>;
}

export default function SettlementClient({ settings, role = 'GURU' }) {
  const canRecordPayment = ['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI', 'KEUANGAN'].includes(role);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState(null);
  const [payRow, setPayRow] = useState(null);
  const [payStep, setPayStep] = useState('choice');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [pendingType, setPendingType] = useState('BAYAR');   // jenis pembayaran pada langkah konfirmasi
  const [voidTx, setVoidTx] = useState(null);                // transaksi yang akan dibatalkan
  const [voidReason, setVoidReason] = useState('');
  const [voidErr, setVoidErr] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [histNote, setHistNote] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/settlements', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal memuat data pelunasan.');
      setRows(data.rows || []);
    } catch (e) { setError(e.message || 'Tidak dapat terhubung ke server.'); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // Kembali dari halaman Cetak: pulihkan pencarian seperti sebelum klik Cetak.
  useEffect(() => {
    const s = takeReturnState('pelunasan');
    if (s && typeof s.query === 'string') setQuery(s.query);
  }, []);
  const rememberSearch = () => saveReturnState('pelunasan', { query });
  // Preview memegang salinan baris; setelah data dimuat ulang (mis. selesai membatalkan transaksi) ikut diperbarui.
  useEffect(() => {
    setPreview((p) => (p ? (rows || []).find((x) => x.id === p.id) || p : p));
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows || [];
    return (rows || []).filter((r) => [r.registration_id, r.nama_siswa, r.jenis_kelamin].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [rows, query]);
  const stats = useMemo(() => ({
    total: (rows || []).length,
    paid: (rows || []).filter((r) => r.payment_status === 'LUNAS').length,
    partial: (rows || []).filter((r) => r.payment_status === 'BELUM_LUNAS').length,
    unpaid: (rows || []).filter((r) => r.payment_status === 'BELUM_BAYAR').length,
  }), [rows]);

  function openPay(row) {
    setPayRow(row); setPayStep('choice'); setAmount(''); setNotice(''); setPendingType('BAYAR');
  }
  function openHistory(row) {   // dari modal Bayar: lihat riwayat untuk membatalkan transaksi yang salah catat
    setPayRow(null); setPayStep('choice'); setAmount(''); setNotice(''); setHistNote(''); setPreview(row);
  }
  // Langkah 1 -> konfirmasi: tidak ada yang tersimpan sebelum petugas menekan "Ya, Catat Pembayaran".
  function goConfirm(type) {
    if (!payRow) return;
    if (type === 'BAYAR') {
      const n = Number(amount);
      if (!Number.isSafeInteger(n) || n <= 0) { setNotice('Masukkan nominal bulat lebih dari Rp0.'); return; }
      if (n > Number(payRow.remaining || 0)) { setNotice('Nominal melebihi sisa tagihan.'); return; }
    }
    setNotice(''); setPendingType(type); setPayStep('confirm');
  }
  async function submitPayment(type) {
    if (!payRow) return;
    const n = type === 'BAYAR' ? Number(amount) : null;
    if (type === 'BAYAR' && (!Number.isSafeInteger(n) || n <= 0)) { setNotice('Masukkan nominal lebih dari Rp0.'); return false; }
    if (type === 'BAYAR' && n > Number(payRow.remaining || 0)) { setNotice('Nominal melebihi sisa tagihan.'); return false; }
    setSaving(true); setNotice('');
    try {
      const res = await fetch('/api/settlements/payment', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrant_id: payRow.id, payment_type: type, amount: n, expected_remaining: payRow.remaining }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mencatat pembayaran.');
      const paidMessage = `Pembayaran ${data.payment?.payment_type === 'LUNAS' ? 'LUNAS ' : ''}${formatRupiah(data.payment?.payment_amount)} untuk ${payRow.nama_siswa} berhasil dicatat.`;
      setPayRow(null); setPayStep('choice'); setAmount(''); setNotice('');
      await load();
      setError('');
      setTimeout(() => setNotice(paidMessage), 0);
      return true;
    } catch (e) { setNotice(e.message || 'Gagal mencatat pembayaran.'); return false; }
    finally { setSaving(false); }
  }
  const payDirty = !!payRow && !!amount.trim() && (payStep === 'amount' || (payStep === 'confirm' && pendingType === 'BAYAR'));
  async function savePaymentDraft() { return payDirty ? submitPayment('BAYAR') : true; }

  // Batalkan transaksi (void): data tetap tersimpan sebagai riwayat, hanya dikeluarkan dari total.
  function openVoid(tx) { setVoidTx(tx); setVoidReason(''); setVoidErr(''); }
  async function submitVoid() {
    const reason = voidReason.replace(/\s+/g, ' ').trim();
    if (reason.length < 3) { setVoidErr('Alasan pembatalan wajib diisi (minimal 3 karakter).'); return false; }
    setVoiding(true); setVoidErr('');
    try {
      const res = await fetch('/api/settlements/payment/void', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payment_id: voidTx.id, reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Gagal membatalkan pembayaran.');
      const msg = `Pembayaran ${formatRupiah(data.void?.voided_amount)} dibatalkan. Sisa tagihan sekarang ${formatRupiah(data.void?.remaining)}.`;
      setVoidTx(null); setVoidReason('');
      await load();
      setHistNote(msg);
      return true;
    } catch (e) { setVoidErr(e.message || 'Gagal membatalkan pembayaran.'); return false; }
    finally { setVoiding(false); }
  }
  const voidDirty = !!voidTx && !!voidReason.trim();
  function discardPaymentDraft() { setPayRow(null); setPayStep('choice'); setAmount(''); setNotice(''); }
  useUnsavedChanges('payment-amount-draft', { dirty: payDirty, save: savePaymentDraft, discard: discardPaymentDraft, label: 'Nominal pembayaran' });


  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-heading text-2xl font-extrabold sm:text-3xl">Pelunasan</h1><p className="mt-1 text-sm text-slate-600">Data pendaftar aktif dan rincian tagihan perlengkapan sekolah.{canRecordPayment ? ' Pencatatan pembayaran tersedia untuk akun yang berwenang.' : ' Mode hanya lihat: akun GURU tidak dapat mencatat pembayaran.'}</p></div>
        <button onClick={load} className="btn-ghost !py-2"><RefreshCw size={15} />Muat Ulang</button>
      </div>

      {notice && <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"><span className="flex items-center gap-2"><Check size={16} />{notice}</span><button onClick={() => setNotice('')} aria-label="Tutup"><X size={15} /></button></div>}
      {error && <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle size={17} className="mt-0.5 shrink-0" />{error}</div>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Pendaftar Aktif', stats.total, 'text-slate-900'],
          ['Lunas', stats.paid, 'text-emerald-700'],
          ['Belum Lunas', stats.partial, 'text-amber-700'],
          ['Belum Bayar', stats.unpaid, 'text-slate-700'],
        ].map(([label, value, color]) => <div key={label} className="card !p-4"><div className="text-xs font-semibold text-slate-500">{label}</div><div className={`font-heading text-3xl font-extrabold ${color}`}>{value}</div></div>)}
      </div>

      <div className="card space-y-3 !p-4">
        <div className="relative max-w-xl"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><input className="input !pl-9 !pr-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari ID pendaftaran atau nama siswa" /><ClearButton show={!!query} onClear={() => setQuery('')} /></div>
        <div className="text-xs text-slate-500">Menampilkan {shown.length} dari {(rows || []).length} pendaftar aktif.</div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full">
          <thead><tr>
            {['ID', 'NAMA', 'L/P', 'HARGA SERAGAM', 'HARGA PERLENGKAPAN', 'TOTAL PEMBAYARAN', 'AKSI'].map((h) => <th key={h} className="th">{h}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null && <tr><td colSpan={7} className="p-10 text-center text-slate-500"><Loader2 size={18} className="mx-auto mb-2 animate-spin" />Memuat data…</td></tr>}
            {rows !== null && shown.length === 0 && <tr><td colSpan={7} className="p-10 text-center text-sm text-slate-500">Tidak ada pendaftar aktif yang cocok.</td></tr>}
            {shown.map((r) => <tr key={r.id} className="hover:bg-slate-50">
              <td className="td font-bold">{r.registration_id}</td>
              <td className="td min-w-[180px]"><div className="font-semibold">{r.nama_siswa}</div><div className="mt-1"><Status value={r.payment_status} /></div></td>
              <td className="td text-center">{r.jenis_kelamin === 'LAKI-LAKI' ? 'L' : 'P'}</td>
              <td className="td font-semibold">{formatRupiah(r.invoice.uniform_total)}</td>
              <td className="td font-semibold">{formatRupiah(r.invoice.equipment_total)}</td>
              <td className="td font-extrabold text-emerald-800">{r.invoice.grand_total == null ? '-' : formatRupiah(r.invoice.grand_total)}</td>
              <td className="td">
                <div className="flex items-center gap-1.5">
                  <button onClick={() => { setHistNote(''); setPreview(r); }} className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100" title="Preview rincian & riwayat pembayaran" aria-label="Preview"><Eye size={16} /></button>
                  <Link href={`/dashboard/pelunasan/cetak/${r.id}`} onClick={rememberSearch} className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100" title="Cetak A4" aria-label="Cetak"><Printer size={16} /></Link>
                  {canRecordPayment && <button onClick={() => openPay(r)} disabled={r.payment_status === 'LUNAS' || r.payment_status === 'HARGA_BELUM_LENGKAP'} className="rounded-lg bg-emerald-700 p-2 text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300" title="Catat pembayaran" aria-label="Bayar"><Wallet size={16} /></button>}
                </div>
                {r.payment_status === 'HARGA_BELUM_LENGKAP' && <p className="mt-1 max-w-[180px] text-[10px] text-red-600">Harga belum lengkap. Periksa menu Price dan ukuran siswa.</p>}
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>

      {preview && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-2 sm:p-5" onClick={() => setPreview(null)}>
          <div className="flex h-[96vh] w-full max-w-[1100px] flex-col overflow-hidden rounded-2xl bg-slate-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-slate-900 px-4 py-3 text-white sm:px-5">
              <div><div className="font-heading font-bold">Preview Rincian Perlengkapan</div><div className="text-xs text-slate-300">{preview.nama_siswa} • {preview.registration_id}</div></div>
              <div className="flex items-center gap-2">
                <Link href={`/dashboard/pelunasan/cetak/${preview.id}`} onClick={rememberSearch} className="btn-primary !bg-emerald-600 !px-3 !py-2 !text-xs"><Printer size={14} />Cetak A4</Link>
                <button onClick={() => setPreview(null)} className="rounded-lg bg-slate-700 p-2 hover:bg-slate-600" aria-label="Tutup preview"><X size={17} /></button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
              <div className="mx-auto w-fit shadow-xl"><SettlementSheet row={preview} settings={settings} /></div>
              {!preview.invoice.complete && <div className="mx-auto mt-3 max-w-[210mm] rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><b>Harga belum lengkap.</b> {preview.invoice.errors?.join(' ')}</div>}
              {(preview.transactions?.length > 0 || histNote) && (
                <div className="mx-auto mt-3 max-w-[210mm] rounded-xl border border-slate-200 bg-white p-3 text-xs">
                  <b>Riwayat Pembayaran</b>
                  {histNote && <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-50 p-2 font-semibold text-emerald-800"><Check size={13} />{histNote}</p>}
                  <div className="mt-2 space-y-1">
                    {preview.transactions.map((t) => (
                      <div key={t.id} className={`border-t border-slate-100 pt-1.5 ${t.voided_at ? 'text-slate-400' : ''}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={t.voided_at ? 'line-through' : ''}>{new Date(t.created_at).toLocaleString('id-ID')} • {t.received_by_name}</span>
                          <span className="flex items-center gap-2">
                            <b className={t.voided_at ? 'line-through' : ''}>{formatRupiah(t.amount)} ({t.payment_type})</b>
                            {!t.voided_at && canRecordPayment && (
                              <button type="button" onClick={() => openVoid(t)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50" title="Batalkan transaksi ini (salah catat)"><Ban size={12} />Batalkan</button>
                            )}
                          </span>
                        </div>
                        {t.voided_at && (
                          <p className="mt-0.5 text-[11px] font-semibold text-red-600">DIBATALKAN {new Date(t.voided_at).toLocaleString('id-ID')} oleh {t.voided_by_name || 'Petugas'} — {t.void_reason}</p>
                        )}
                      </div>
                    ))}
                  </div>
                  {canRecordPayment && <p className="mt-2 text-[11px] text-slate-500">Salah catat nominal? Batalkan transaksinya, lalu catat ulang lewat tombol Bayar. Transaksi yang dibatalkan tidak dihitung dan tetap tersimpan sebagai riwayat.</p>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <Modal open={!!payRow} onClose={() => { setPayRow(null); setPayStep('choice'); setAmount(''); }} title="Catat Pembayaran"
        dirty={payDirty} onSave={savePaymentDraft} onDiscard={discardPaymentDraft} busy={saving}>
        {payRow && <>
          <p className="mb-4 text-xs text-slate-500">{payRow.nama_siswa} • {payRow.registration_id}</p>
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Total tagihan</span><b>{formatRupiah(payRow.invoice.grand_total)}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Sudah dibayar</span><b>{formatRupiah(payRow.paid_total)}</b></div>
            <div className="flex justify-between border-t border-slate-200 pt-2"><span className="font-bold">Sisa pembayaran</span><b className="text-lg text-emerald-700">{formatRupiah(payRow.remaining)}</b></div>
          </div>
          {payStep === 'choice' ? (
            <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-600">Pilih jenis pembayaran yang akan dicatat.</p>
              <button type="button" onClick={() => setPayStep('amount')} className="flex w-full items-center gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-emerald-400 hover:bg-emerald-50">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700"><Wallet size={19} /></span><span><b className="block">BAYAR</b><span className="text-xs text-slate-500">Masukkan nominal pembayaran sebagian.</span></span>
              </button>
              <button type="button" onClick={() => goConfirm('LUNAS')} disabled={saving} className="flex w-full items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-left hover:bg-emerald-100 disabled:opacity-60">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-700 text-white"><CheckCircle2 size={19} /></span><span><b className="block text-emerald-900">LUNAS</b><span className="text-xs text-emerald-800">Otomatis mencatat seluruh sisa tagihan.</span></span>
              </button>
              {payRow.transactions?.length > 0 && (
                <button type="button" onClick={() => openHistory(payRow)} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:underline"><Ban size={13} />Salah catat sebelumnya? Lihat riwayat &amp; batalkan</button>
              )}
            </div>
          ) : payStep === 'amount' ? (
            <div className="mt-4 space-y-3">
              <button type="button" onClick={() => { setPayStep('choice'); setAmount(''); setNotice(''); }} disabled={saving} className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 hover:underline"><ArrowLeft size={15} />Kembali ke pilihan Bayar / Lunas</button>
              <label className="label">Nominal yang dibayarkan (Rp)</label>
              <input autoFocus className="input !py-3 text-lg font-bold" type="number" min="1" max={payRow.remaining || undefined} step="1000" value={amount} onChange={(e) => { setAmount(e.target.value); setNotice(''); }} placeholder="Masukkan nominal pembayaran" />
              {Number(amount) > 0 && <p className="text-xs text-slate-500">Terbaca: <b>{formatRupiah(Number(amount))}</b></p>}
              <button type="button" onClick={() => goConfirm('BAYAR')} disabled={saving || !amount || Number(amount) <= 0} className="btn-primary w-full"><Check size={16} />Lanjut: Periksa Pembayaran</button>
            </div>
          ) : (() => {
            const payNow = pendingType === 'LUNAS' ? Number(payRow.remaining || 0) : Number(amount);
            const after = Math.max(0, Number(payRow.remaining || 0) - payNow);
            return (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-sm">
                  <p className="font-bold text-amber-900">Periksa kembali sebelum disimpan</p>
                  <div className="mt-2 flex justify-between"><span className="text-slate-600">Pembayaran yang dicatat</span><b className="text-lg text-emerald-800">{formatRupiah(payNow)}</b></div>
                  <div className="flex justify-between"><span className="text-slate-600">Sisa tagihan setelahnya</span><b>{formatRupiah(after)}</b></div>
                  {after === 0 && <p className="mt-2 rounded-lg bg-emerald-100 p-2 text-xs font-semibold text-emerald-900">Nominal ini melunasi seluruh sisa tagihan, sehingga dicatat sebagai <b>LUNAS</b>.</p>}
                  <p className="mt-2 text-[11px] text-slate-600">Transaksi tidak dapat diedit. Bila ternyata salah, batalkan lewat Riwayat Pembayaran (ikon mata) dengan alasan, lalu catat ulang.</p>
                </div>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => { setPayStep(pendingType === 'LUNAS' ? 'choice' : 'amount'); setNotice(''); }} disabled={saving} className="btn-ghost justify-center"><ArrowLeft size={15} />Kembali</button>
                  <button type="button" onClick={() => submitPayment(pendingType)} disabled={saving} className="btn-primary justify-center">{saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}Ya, Catat Pembayaran</button>
                </div>
              </div>
            );
          })()}
          {notice && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">{notice}</p>}
          {payStep === 'choice' && <button type="button" data-modal-close onClick={() => setPayRow(null)} disabled={saving} className="mt-4 w-full rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">Batal</button>}
        </>}
      </Modal>

      <Modal open={!!voidTx} onClose={() => setVoidTx(null)} title="Batalkan Pembayaran?" tone="warn"
        dirty={voidDirty} onSave={submitVoid} onDiscard={() => setVoidReason('')} busy={voiding}>
        {voidTx && <>
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            Transaksi <b>{formatRupiah(voidTx.amount)}</b> ({voidTx.payment_type}) pada {new Date(voidTx.created_at).toLocaleString('id-ID')} oleh {voidTx.received_by_name} akan <b>dibatalkan</b> dan tidak dihitung lagi ke total pembayaran.
          </div>
          <p className="mt-2 text-xs text-slate-500">Data tidak dihapus: tetap tampil di riwayat (dicoret) lengkap dengan alasan dan nama pembatal.</p>
          <label className="label mt-3">Alasan pembatalan (wajib)</label>
          <input autoFocus className="input" value={voidReason} maxLength={300} onChange={(e) => { setVoidReason(e.target.value); setVoidErr(''); }} placeholder="Contoh: salah ketik nominal / salah pilih siswa" />
          {voidErr && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-xs font-semibold text-red-700">{voidErr}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" data-modal-close className="btn-ghost" disabled={voiding}>Kembali</button>
            <button type="button" className="btn-danger" onClick={submitVoid} disabled={voiding || voidReason.trim().length < 3}>{voiding ? 'Membatalkan…' : 'Ya, Batalkan Pembayaran'}</button>
          </div>
        </>}
      </Modal>
    </div>
  );
}
