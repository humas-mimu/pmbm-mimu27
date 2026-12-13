import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';

// Batalkan (void) satu transaksi pembayaran yang salah catat. Data tidak dihapus: ditandai batal + alasan + siapa/kapan,
// lalu dikeluarkan dari total pembayaran. Untuk mengoreksi nominal: batalkan transaksi lalu catat ulang lewat menu Bayar.
export async function POST(req) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI', 'KEUANGAN']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const paymentId = String(body.payment_id || '');
  const reason = String(body.reason || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return NextResponse.json({ error: 'Data transaksi tidak valid.' }, { status: 400 });
  if (reason.length < 3) return NextResponse.json({ error: 'Alasan pembatalan wajib diisi (minimal 3 karakter).' }, { status: 422 });

  const { data, error } = await db().rpc('void_pmbm_payment', {
    p_payment_id: paymentId,
    p_user_id: auth.user.id,
    p_user_name: auth.user.name,
    p_reason: reason,
  });
  if (error) {
    const msg = error.message || '';
    if (/tidak ditemukan|sudah dibatalkan|Alasan pembatalan/i.test(msg)) return NextResponse.json({ error: msg }, { status: 422 });
    console.error('POST /api/settlements/payment/void:', error);
    const hint = /void_pmbm_payment|voided_at|function|schema cache/i.test(msg) ? ' Pastikan migrasi 015_payment_void.sql sudah dijalankan.' : '';
    return NextResponse.json({ error: `Gagal membatalkan pembayaran.${hint}` }, { status: 500 });
  }
  console.info(`[AUDIT] ${auth.user.username} membatalkan pembayaran ${paymentId} (Rp${data?.voided_amount}) — alasan: ${reason}`);
  return NextResponse.json({ ok: true, void: data });
}
