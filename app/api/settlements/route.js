import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { calculateInvoice, createDefaultPriceConfig, formatRupiah, mergePriceComponentGroups } from '@/lib/pricing';
import { getSizes } from '@/lib/uniform';
export const dynamic = 'force-dynamic';

// Supabase biasanya mengembalikan maksimal 1.000 baris per permintaan.
// Ambil halaman berikutnya sampai seluruh data tersedia.
async function fetchAll(makeQuery, pageSize = 1000) {
  const all = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await makeQuery().range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const batch = data || [];
    all.push(...batch);
    if (batch.length < pageSize) break;
  }
  return { data: all, error: null };
}

export async function GET() {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'GURU', 'KOPERASI', 'KEUANGAN']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const [registrantsRes, settingsRes, billsRes, transactionsRes] = await Promise.all([
    fetchAll(() => db().from('registrants')
      .select('id,registration_id,nama_siswa,jenis_kelamin,ukuran_baju,ukuran_bawahan,ukuran_olahraga,gelombang,status,created_at')
      .eq('status', 'ACTIVE').order('created_at', { ascending: false }).order('id', { ascending: true })),
    db().from('school_settings').select('uniform_sizes,price_config,price_component_groups').eq('id', 1).maybeSingle(),
    fetchAll(() => db().from('registrant_bills').select('*').order('id', { ascending: true })),
    fetchAll(() => db().from('payment_transactions').select('*').order('created_at', { ascending: true }).order('id', { ascending: true })),
  ]);
  const error = registrantsRes.error || settingsRes.error || billsRes.error || transactionsRes.error;
  if (error) {
    const hint = /price_component_groups/.test(error.message || '')
      ? ' Jalankan supabase/migrations/013_price_component_groups.sql di Supabase SQL Editor.'
      : /registrant_bills|payment_transactions|price_config/.test(error.message || '')
        ? ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal memuat data pelunasan.${hint}` }, { status: 500 });
  }

  const registrants = registrantsRes.data || [];
  const sizes = getSizes(settingsRes.data);
  const config = settingsRes.data?.price_config?.genders
    ? mergePriceComponentGroups(settingsRes.data.price_config, settingsRes.data.price_component_groups, sizes)
    : createDefaultPriceConfig(sizes);
  // Tagihan yang belum pernah dibayar dihitung dari konfigurasi Price terbaru.
  // Snapshot baru dikunci oleh fungsi transaksi saat pembayaran pertama berhasil.
  const bills = new Map((billsRes.data || []).map((b) => [b.registrant_id, b]));

  const transactionsByBill = new Map();
  for (const t of transactionsRes.data || []) {
    const list = transactionsByBill.get(t.bill_id) || [];
    list.push(t);
    transactionsByBill.set(t.bill_id, list);
  }

  const rows = registrants.map((r) => {
    const bill = bills.get(r.id);
    const invoice = bill ? {
      gender: bill.jenis_kelamin,
      sizes: bill.sizes,
      uniforms: bill.details?.uniforms || [],
      equipment: bill.details?.equipment || [],
      uniform_total: Number(bill.uniform_total),
      equipment_total: Number(bill.equipment_total),
      grand_total: Number(bill.grand_total),
      complete: true,
      errors: [],
    } : calculateInvoice(r, config, sizes);
    const transactions = bill ? (transactionsByBill.get(bill.id) || []) : [];
    // Transaksi yang dibatalkan (voided_at terisi) tetap tampil di riwayat, tetapi tidak dihitung.
    const paidTotal = transactions.reduce((sum, t) => sum + (t.voided_at ? 0 : Number(t.amount || 0)), 0);
    const remaining = invoice.grand_total == null ? null : Math.max(0, invoice.grand_total - paidTotal);
    return {
      ...r,
      jenis_kelamin: bill?.jenis_kelamin || r.jenis_kelamin,
      invoice,
      bill_id: bill?.id || null,
      transactions,
      paid_total: paidTotal,
      remaining,
      payment_status: invoice.grand_total == null ? 'HARGA_BELUM_LENGKAP' : remaining === 0 ? 'LUNAS' : paidTotal > 0 ? 'BELUM_LUNAS' : 'BELUM_BAYAR',
      uniform_price_label: formatRupiah(invoice.uniform_total),
      equipment_price_label: formatRupiah(invoice.equipment_total),
    };
  });

  return NextResponse.json({ rows, role: auth.user.role, count: rows.length });
}
