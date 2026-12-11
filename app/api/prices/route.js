import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { normalizePriceConfig, validatePriceConfig } from '@/lib/pricing';
import { SETTINGS_TAG } from '@/lib/settings';
import { getSizes } from '@/lib/uniform';
import { normalizeWaves } from '@/lib/registration';
export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { data, error } = await db().from('school_settings').select('uniform_sizes,price_config,registration_waves').eq('id', 1).maybeSingle();
  if (error) {
    const hint = /price_config/.test(error.message || '') ? ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal memuat pengaturan harga.${hint}` }, { status: 500 });
  }
  const sizes = getSizes(data);
  const waves = [...new Set(normalizeWaves(data?.registration_waves).map((wave) => wave.name))];
  return NextResponse.json({ sizes, waves, config: normalizePriceConfig(data?.price_config, sizes) });
}

export async function PUT(req) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const body = await req.json().catch(() => ({}));
  const checked = validatePriceConfig(body.config);
  if (checked.error) return NextResponse.json({ error: checked.error }, { status: 422 });
  // Pastikan baris singleton school_settings (id=1) benar-benar tersedia.
  // UPDATE tanpa row yang cocok dapat terlihat berhasil meskipun tidak ada data tersimpan;
  // kondisi itu membuat konfigurasi baru kembali ke default saat halaman dimuat ulang.
  const { data: saved, error } = await db()
    .from('school_settings')
    .upsert({
      id: 1,
      price_config: checked.config,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    .select('price_config,uniform_sizes')
    .single();

  if (error || !saved) {
    console.error('PUT /api/prices: gagal menyimpan konfigurasi harga', error);
    const message = error?.message || 'Database tidak mengembalikan konfigurasi yang tersimpan.';
    const hint = /price_config/.test(message) ? ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal menyimpan pengaturan harga: ${message}.${hint}` }, { status: 500 });
  }

  // Balikkan data yang dibaca kembali dari database, bukan hanya payload dari browser.
  // Dengan demikian state UI hanya dianggap tersimpan setelah round-trip database berhasil.
  const persistedConfig = normalizePriceConfig(saved.price_config, getSizes(saved));
  revalidateTag(SETTINGS_TAG);
  return NextResponse.json({ ok: true, config: persistedConfig });
}
