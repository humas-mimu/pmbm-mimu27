import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { FileText } from 'lucide-react';
import SettlementSheet from '@/components/SettlementSheet';
import PrintButton from '@/components/PrintButton';
import { db } from '@/lib/supabase';
import { getUser } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { calculateInvoice, createDefaultPriceConfig, mergePriceComponentGroups } from '@/lib/pricing';
import { getSizes } from '@/lib/uniform';
export const dynamic = 'force-dynamic';

const clean = (t) => String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();

export async function generateMetadata({ params }) {
  const { data: r } = await db().from('registrants').select('nama_siswa,registration_id').eq('id', params.id).maybeSingle();
  return { title: { absolute: r ? `Daftar Harga Perlengkapan - ${clean(r.nama_siswa)} - ${r.registration_id}` : 'Daftar Harga Perlengkapan' } };
}

export default async function PelunasanPrintPage({ params }) {
  const user = await getUser();
  if (!user || !['ADMIN', 'PENANGGUNG_JAWAB', 'GURU', 'KOPERASI', 'KEUANGAN'].includes(user.role)) redirect('/login');
  const [{ data: registrant }, settings] = await Promise.all([
    db().from('registrants').select('*').eq('id', params.id).eq('status', 'ACTIVE').maybeSingle(),
    getSettings(),
  ]);
  if (!registrant) notFound();
  const [{ data: initialBill }, { data: settingsRow }] = await Promise.all([
    db().from('registrant_bills').select('*').eq('registrant_id', registrant.id).maybeSingle(),
    db().from('school_settings').select('uniform_sizes,price_config,price_component_groups').eq('id', 1).maybeSingle(),
  ]);
  const bill = initialBill;
  let invoice;
  if (bill) {
    invoice = {
      gender: bill.jenis_kelamin,
      sizes: bill.sizes || {},
      uniforms: bill.details?.uniforms || [],
      equipment: bill.details?.equipment || [],
      uniform_total: Number(bill.uniform_total),
      equipment_total: Number(bill.equipment_total),
      grand_total: Number(bill.grand_total),
      complete: true,
      errors: [],
    };
  } else {
    const sizes = getSizes(settingsRow);
    const config = settingsRow?.price_config?.genders
      ? mergePriceComponentGroups(settingsRow.price_config, settingsRow.price_component_groups, sizes)
      : createDefaultPriceConfig(sizes);
    invoice = calculateInvoice(registrant, config, sizes);
    // Belum ada pembayaran: pratinjau/cetak mengikuti konfigurasi Price terbaru.
    // Snapshot tagihan dibuat atomik saat pembayaran pertama dicatat.
  }
  const { data: transactions } = bill
    ? await db().from('payment_transactions').select('*').eq('bill_id', bill.id).order('created_at', { ascending: true })
    : { data: [] };
  const row = {
    ...registrant,
    jenis_kelamin: bill?.jenis_kelamin || registrant.jenis_kelamin,
    invoice,
    paid_total: (transactions || []).reduce((sum, t) => sum + (t.voided_at ? 0 : Number(t.amount || 0)), 0),
    transactions: transactions || [],
  };
  const title = `Daftar Harga Perlengkapan - ${clean(registrant.nama_siswa)} - ${registrant.registration_id}`;
  return (
    <div className="mx-auto my-3 w-full max-w-[900px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl print:m-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-slate-900 px-5 py-4 text-white">
        <div className="flex items-center gap-2"><FileText size={19} className="text-emerald-400" /><span className="font-heading font-bold">Pratinjau Daftar Harga Perlengkapan (A4)</span></div>
        <div className="flex items-center gap-2"><PrintButton title={title} /><Link href="/dashboard/pelunasan" className="rounded-xl bg-slate-700 px-3.5 py-2 text-xs font-semibold hover:bg-slate-600">Kembali</Link></div>
      </div>
      {!invoice.complete && <div className="no-print border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-900"><b>Harga belum lengkap.</b> {invoice.errors?.join(' ')}</div>}
      <SettlementSheet row={row} settings={settings} />
    </div>
  );
}
