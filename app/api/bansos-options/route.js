import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { getBansosOptions, normBansosList, BANSOS_MAX_ITEMS, BANSOS_MAX_LEN } from '@/lib/bansos';
export const dynamic = 'force-dynamic';

// Semua petugas boleh MELIHAT daftar pilihan (untuk modal Bansos); hanya Admin & Penanggung Jawab yang boleh mengubahnya.
export async function GET() {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'GURU', 'KOPERASI', 'KEUANGAN']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  return NextResponse.json({ options: await getBansosOptions(), can_manage: ['ADMIN', 'PENANGGUNG_JAWAB'].includes(auth.user.role) });
}

export async function PUT(req) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB']);
  if (auth.error) {
    const msg = auth.status === 403 ? 'Hanya Admin dan Penanggung Jawab yang dapat mengubah daftar jenis Bansos.' : auth.error;
    return NextResponse.json({ error: msg }, { status: auth.status });
  }
  const b = await req.json().catch(() => ({}));
  if (!Array.isArray(b.options)) return NextResponse.json({ error: 'Daftar jenis Bansos tidak valid.' }, { status: 422 });
  if (b.options.some((v) => String(v ?? '').trim().length > BANSOS_MAX_LEN)) {
    return NextResponse.json({ error: `Nama jenis Bansos maksimal ${BANSOS_MAX_LEN} karakter.` }, { status: 422 });
  }
  const options = normBansosList(b.options);
  if (b.options.length > BANSOS_MAX_ITEMS && options.length >= BANSOS_MAX_ITEMS) {
    return NextResponse.json({ error: `Maksimal ${BANSOS_MAX_ITEMS} jenis Bansos.` }, { status: 422 });
  }

  const { error } = await db().from('school_settings').update({ bansos_options: options }).eq('id', 1);
  if (error) {
    console.error('PUT /api/bansos-options:', error);
    const hint = /bansos/.test(error.message || '') ? ' → Jalankan dulu supabase/migrations/014_bansos.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal menyimpan daftar Bansos.${hint}` }, { status: 500 });
  }
  console.info(`[AUDIT] ${auth.user.username} mengubah daftar jenis Bansos: ${options.join(', ') || '(kosong)'}`);
  return NextResponse.json({ ok: true, options });
}
