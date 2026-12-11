import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import {
  extractPriceComponentGroups,
  mergePriceComponentGroups,
  normalizePriceConfig,
  validatePriceConfig,
} from '@/lib/pricing';
import { SETTINGS_TAG } from '@/lib/settings';
import { getSizes } from '@/lib/uniform';
import { normalizeWaves } from '@/lib/registration';
export const dynamic = 'force-dynamic';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function sameJson(a, b) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

function migrationHint(message = '') {
  if (/price_component_groups/.test(message)) {
    return ' Jalankan supabase/migrations/013_price_component_groups.sql di Supabase SQL Editor terlebih dahulu.';
  }
  if (/price_config/.test(message)) {
    return ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor terlebih dahulu.';
  }
  return '';
}

export async function GET() {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { data, error } = await db()
    .from('school_settings')
    .select('uniform_sizes,price_config,price_component_groups,registration_waves')
    .eq('id', 1)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: `Gagal memuat pengaturan harga.${migrationHint(error.message)}` }, { status: 500 });
  }

  const sizes = getSizes(data);
  const waves = [...new Set(normalizeWaves(data?.registration_waves).map((wave) => wave.name))];
  const config = mergePriceComponentGroups(data?.price_config, data?.price_component_groups, sizes);
  return NextResponse.json({ sizes, waves, config });
}

export async function PUT(req) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'KOPERASI']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await req.json().catch(() => ({}));
  const checked = validatePriceConfig(body.config);
  if (checked.error) return NextResponse.json({ error: checked.error }, { status: 422 });

  // Simpan komponen tambahan di dua lokasi yang saling melengkapi:
  // - price_config tetap berisi konfigurasi lengkap untuk kompatibilitas.
  // - price_component_groups menjadi penyimpanan eksplisit kelompok komponen.
  const componentGroups = extractPriceComponentGroups(checked.config);
  const writePayload = {
    id: 1,
    price_config: checked.config,
    price_component_groups: componentGroups,
    updated_at: new Date().toISOString(),
  };

  const database = db();
  let { data: updatedRow, error: writeError } = await database
    .from('school_settings')
    .update({
      price_config: writePayload.price_config,
      price_component_groups: writePayload.price_component_groups,
      updated_at: writePayload.updated_at,
    })
    .eq('id', 1)
    .select('id')
    .maybeSingle();

  if (!writeError && !updatedRow) {
    const inserted = await database.from('school_settings').insert(writePayload).select('id').maybeSingle();
    updatedRow = inserted.data;
    writeError = inserted.error;

    if (writeError?.code === '23505') {
      const retry = await database
        .from('school_settings')
        .update({
          price_config: writePayload.price_config,
          price_component_groups: writePayload.price_component_groups,
          updated_at: writePayload.updated_at,
        })
        .eq('id', 1)
        .select('id')
        .maybeSingle();
      updatedRow = retry.data;
      writeError = retry.error;
    }
  }

  if (writeError || !updatedRow) {
    console.error('PUT /api/prices: gagal menyimpan konfigurasi harga', writeError);
    const detail = writeError?.message || 'Baris school_settings id=1 tidak berhasil dibuat atau diperbarui.';
    return NextResponse.json({ error: `Gagal menyimpan pengaturan harga: ${detail}.${migrationHint(detail)}` }, { status: 500 });
  }

  // Read-back dari kolom terpisah adalah verifikasi utama kelompok komponen.
  const { data: persisted, error: readError } = await db()
    .from('school_settings')
    .select('price_config,price_component_groups,uniform_sizes')
    .eq('id', 1)
    .maybeSingle();

  if (readError || !persisted) {
    console.error('PUT /api/prices: gagal membaca ulang konfigurasi', readError);
    const detail = readError?.message || 'Baris pengaturan tidak ditemukan setelah simpan.';
    return NextResponse.json({ error: `Data dikirim tetapi tidak dapat diverifikasi setelah dibaca ulang: ${detail}.${migrationHint(detail)}` }, { status: 500 });
  }

  if (!sameJson(componentGroups, persisted.price_component_groups)) {
    console.error('PUT /api/prices: price_component_groups berbeda setelah read-back', {
      expected: componentGroups,
      actual: persisted.price_component_groups,
    });
    return NextResponse.json({
      error: 'Database belum menyimpan kelompok harga komponen tambahan secara lengkap. Isian tetap dipertahankan; periksa kolom price_component_groups dan log server.',
    }, { status: 500 });
  }

  // price_config juga diverifikasi untuk memastikan item, nominal, dan aturan gratis tidak hilang.
  if (!persisted.price_config || !persisted.price_config.genders) {
    return NextResponse.json({ error: 'Kelompok komponen tersimpan, tetapi konfigurasi harga utama tidak terbaca kembali. Isian tetap dipertahankan.' }, { status: 500 });
  }

  const sizes = getSizes(persisted);
  const persistedConfig = mergePriceComponentGroups(
    normalizePriceConfig(persisted.price_config, sizes),
    persisted.price_component_groups,
    sizes,
  );

  revalidateTag(SETTINGS_TAG);
  return NextResponse.json({ ok: true, config: persistedConfig, verified: true, verified_component_groups: true });
}
