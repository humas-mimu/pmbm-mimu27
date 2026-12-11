import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { normalizePriceConfig, validatePriceConfig } from '@/lib/pricing';
import { SETTINGS_TAG } from '@/lib/settings';
import { getSizes } from '@/lib/uniform';
import { normalizeWaves } from '@/lib/registration';
export const dynamic = 'force-dynamic';

// Bandingkan kelompok harga komponen tambahan berdasarkan data inti yang wajib
// tersimpan. Ini mendeteksi kasus ketika payload diterima tetapi JSONB yang dibaca
// kembali ternyata kehilangan komponen atau kelompoknya.
function extraGroupsSnapshot(config) {
  const genders = config?.genders || {};
  return ['LAKI-LAKI', 'PEREMPUAN'].flatMap((gender) =>
    (genders[gender]?.uniforms || []).map((item) => ({
      gender,
      itemId: String(item.id || ''),
      extraName: item.extra == null ? null : String(item.extra.name || ''),
      groups: (Array.isArray(item.extra?.groups) ? item.extra.groups : []).map((group) => ({
        id: String(group.id || ''),
        sizes: (Array.isArray(group.sizes) ? group.sizes : []).map(String),
        price: Number(group.price),
      })),
    })),
  );
}

function sameExtraGroups(a, b) {
  return JSON.stringify(extraGroupsSnapshot(a)) === JSON.stringify(extraGroupsSnapshot(b));
}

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
  // Simpan konfigurasi harga, lalu baca kembali dari database secara terpisah.
  // Read-back ini memastikan kelompok harga komponen tambahan benar-benar menetap
  // di JSONB, bukan hanya muncul pada response request tulis.
  const writePayload = {
    id: 1,
    price_config: checked.config,
    updated_at: new Date().toISOString(),
  };
  const database = db();
  // Utamakan UPDATE pada baris singleton yang sudah ada. Jika instalasi tidak
  // memiliki baris id=1, buat barisnya lalu lakukan read-back yang sama.
  let { data: updatedRow, error: writeError } = await database
    .from('school_settings')
    .update({ price_config: writePayload.price_config, updated_at: writePayload.updated_at })
    .eq('id', 1)
    .select('id')
    .maybeSingle();

  if (!writeError && !updatedRow) {
    const inserted = await database
      .from('school_settings')
      .insert(writePayload)
      .select('id')
      .maybeSingle();
    updatedRow = inserted.data;
    writeError = inserted.error;

    // Menangani kemungkinan baris id=1 dibuat bersamaan oleh request lain.
    if (writeError?.code === '23505') {
      const retry = await database
        .from('school_settings')
        .update({ price_config: writePayload.price_config, updated_at: writePayload.updated_at })
        .eq('id', 1)
        .select('id')
        .maybeSingle();
      updatedRow = retry.data;
      writeError = retry.error;
    }
  }

  if (writeError || !updatedRow) {
    console.error('PUT /api/prices: gagal menyimpan konfigurasi harga', writeError);
    const message = writeError?.message || 'Baris school_settings id=1 tidak berhasil dibuat atau diperbarui.';
    const hint = /price_config/.test(message) ? ' Jalankan supabase/migrations/010_price_and_payments.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal menyimpan pengaturan harga: ${message}.${hint}` }, { status: 500 });
  }

  const { data: persisted, error: readError } = await db()
    .from('school_settings')
    .select('price_config,uniform_sizes')
    .eq('id', 1)
    .maybeSingle();

  if (readError || !persisted) {
    console.error('PUT /api/prices: gagal membaca ulang konfigurasi setelah simpan', readError);
    return NextResponse.json({
      error: `Pengaturan dikirim ke database tetapi belum bisa diverifikasi saat dibaca ulang${readError?.message ? `: ${readError.message}` : '.'}`,
    }, { status: 500 });
  }

  if (!sameExtraGroups(checked.config, persisted.price_config)) {
    const expected = extraGroupsSnapshot(checked.config);
    const actual = extraGroupsSnapshot(persisted.price_config);
    console.error('PUT /api/prices: kelompok komponen tambahan berbeda setelah read-back', {
      expected: expected.map((item) => ({ gender: item.gender, itemId: item.itemId, groupCount: item.groups.length })),
      actual: actual.map((item) => ({ gender: item.gender, itemId: item.itemId, groupCount: item.groups.length })),
    });
    return NextResponse.json({
      error: 'Database belum menyimpan seluruh kelompok harga komponen tambahan. Isian di halaman tetap dipertahankan; silakan coba Simpan lagi atau hubungi pengelola aplikasi.',
    }, { status: 500 });
  }

  const persistedConfig = normalizePriceConfig(persisted.price_config, getSizes(persisted));

  revalidateTag(SETTINGS_TAG);
  return NextResponse.json({ ok: true, config: persistedConfig, verified: true });
}
