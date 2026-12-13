import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { calculateInvoice, createDefaultPriceConfig, mergePriceComponentGroups } from '@/lib/pricing';
import { getSizes } from '@/lib/uniform';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI', 'KEUANGAN']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const id = String(body.registrant_id || '');
  const paymentType = String(body.payment_type || '');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['BAYAR', 'LUNAS'].includes(paymentType)) {
    return NextResponse.json({ error: 'Data pembayaran tidak valid.' }, { status: 400 });
  }
  // Sisa tagihan yang dilihat petugas di layar (opsional). Bila di database sudah berbeda, pencatatan ditolak.
  const expectedRemaining = body.expected_remaining == null ? null : Number(body.expected_remaining);
  if (expectedRemaining !== null && (!Number.isSafeInteger(expectedRemaining) || expectedRemaining < 0)) {
    return NextResponse.json({ error: 'Data pembayaran tidak valid.' }, { status: 400 });
  }
  const amount = paymentType === 'BAYAR' ? Number(body.amount) : null;
  if (paymentType === 'BAYAR' && (!Number.isSafeInteger(amount) || amount <= 0)) {
    return NextResponse.json({ error: 'Masukkan nominal pembayaran yang valid.' }, { status: 422 });
  }

  const [{ data: registrant, error: registrantError }, { data: currentBill, error: billError }] = await Promise.all([
    db().from('registrants').select('id,registration_id,nama_siswa,jenis_kelamin,ukuran_baju,ukuran_bawahan,ukuran_olahraga,gelombang,status').eq('id', id).maybeSingle(),
    db().from('registrant_bills').select('id').eq('registrant_id', id).maybeSingle(),
  ]);
  if (registrantError || billError) return NextResponse.json({ error: 'Gagal memeriksa tagihan. Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' }, { status: 500 });
  if (!registrant || registrant.status !== 'ACTIVE') return NextResponse.json({ error: 'Pendaftar tidak ditemukan atau sudah tidak aktif.' }, { status: 404 });

  let snapshot = null;
  if (!currentBill) {
    const { data: settings, error } = await db().from('school_settings').select('uniform_sizes,price_config,price_component_groups').eq('id', 1).maybeSingle();
    if (error) {
      const hint = /price_component_groups/.test(error.message || '') ? ' Jalankan supabase/migrations/013_price_component_groups.sql di Supabase SQL Editor.' : '';
      return NextResponse.json({ error: `Gagal membaca konfigurasi harga.${hint}` }, { status: 500 });
    }
    const sizes = getSizes(settings);
    const config = settings?.price_config?.genders
      ? mergePriceComponentGroups(settings.price_config, settings.price_component_groups, sizes)
      : createDefaultPriceConfig(sizes);
    const invoice = calculateInvoice(registrant, config, sizes);
    if (!invoice.complete) return NextResponse.json({ error: 'Harga belum dapat dihitung. Periksa pengaturan Price dan ukuran siswa.', details: invoice.errors }, { status: 422 });
    snapshot = {
      sizes: invoice.sizes,
      details: { uniforms: invoice.uniforms, equipment: invoice.equipment },
      uniform_total: invoice.uniform_total,
      equipment_total: invoice.equipment_total,
      grand_total: invoice.grand_total,
    };
  }

  const { data, error } = await db().rpc('record_pmbm_payment', {
    p_registrant_id: id,
    p_amount: amount,
    p_payment_type: paymentType,
    p_received_by_user_id: auth.user.id,
    p_received_by_name: auth.user.name,
    p_snapshot: snapshot,
    p_expected_remaining: expectedRemaining,
  });
  if (error) {
    const msg = error.message || '';
    if (/melebihi sisa/i.test(msg)) return NextResponse.json({ error: msg }, { status: 422 });
    if (/sudah lunas|sudah berubah|tidak aktif|belum diatur|tidak valid|lebih dari/i.test(msg)) return NextResponse.json({ error: msg }, { status: 422 });
    console.error('POST /api/settlements/payment:', error);
    const hint = /record_pmbm_payment|function|schema cache/i.test(msg) ? ' Pastikan migrasi 010_price_and_payments.sql dan 015_payment_void.sql sudah dijalankan.' : '';
    return NextResponse.json({ error: `Gagal mencatat pembayaran.${hint}` }, { status: 500 });
  }
  return NextResponse.json({ ok: true, payment: data });
}
