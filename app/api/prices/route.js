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
  const { error } = await db().from('school_settings').update({ price_config: checked.config, updated_at: new Date().toISOString() }).eq('id', 1);
  if (error) {
    const hint = /price_config/.test(error.message || '') ? ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal menyimpan pengaturan harga.${hint}` }, { status: 500 });
  }
  revalidateTag(SETTINGS_TAG);
  return NextResponse.json({ ok: true, config: checked.config });
}
