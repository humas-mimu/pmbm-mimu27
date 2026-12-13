import { NextResponse } from 'next/server';
import { db } from '@/lib/supabase';
import { requireUser } from '@/lib/auth';
import { cleanRegistrant } from '@/lib/validate';
import { getSettings } from '@/lib/settings';
import { normalizeWaves } from '@/lib/registration';
import { resolveBansos } from '@/lib/bansos';
export const dynamic = 'force-dynamic';

const bool = (v) => !!v;
const hasKey = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Bansos hanya diproses bila dikirim (is_bansos ada di body), supaya aksi lain tidak menimpa data bansos.
async function bansosPatch(b, id) {
  if (!hasKey(b, 'is_bansos')) return {};
  let current = [];
  if (b.is_bansos) {
    const { data: cur } = await db().from('registrants').select('bansos_types').eq('id', id).maybeSingle();
    current = cur?.bansos_types || [];
  }
  return resolveBansos(b, current);
}

export async function PATCH(req, { params }) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB', 'GURU', 'KOPERASI']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const b = await req.json().catch(() => ({}));
  if (auth.user.role === 'KOPERASI' && ['cancel', 'restore'].includes(b.action)) {
    return NextResponse.json({ error: 'Akun KOPERASI tidak memiliki izin untuk mengarsipkan atau memulihkan data pendaftar.' }, { status: 403 });
  }
  const now = new Date().toISOString();
  let patch;

  switch (b.action) {
    case 'checklist': {
      patch = { is_akta_kelahiran: bool(b.is_akta_kelahiran), is_ktp_ortu: bool(b.is_ktp_ortu), is_kk: bool(b.is_kk) };
      const bs = await bansosPatch(b, params.id);
      if (bs.error) return NextResponse.json({ error: bs.error }, { status: 422 });
      Object.assign(patch, bs.patch);
      break;
    }
    case 'cancel':
      patch = { status: 'CANCELLED', cancel_reason: String(b.reason || '').trim().slice(0, 500) || null };
      break;
    case 'restore':
      patch = { status: 'ACTIVE', cancel_reason: null };
      break;
    case 'update': {
      const { data, errors } = cleanRegistrant(b);
      if (Object.keys(errors).length) return NextResponse.json({ error: 'Data belum lengkap / valid.', errors }, { status: 422 });
      patch = {
        ...data,
        is_akta_kelahiran: bool(b.is_akta_kelahiran), is_ktp_ortu: bool(b.is_ktp_ortu), is_kk: bool(b.is_kk),
      };
      const bs = await bansosPatch(b, params.id);
      if (bs.error) return NextResponse.json({ error: bs.error, errors: { bansos: bs.error } }, { status: 422 });
      Object.assign(patch, bs.patch);
      // Gelombang hanya berubah bila dikirim (dropdown di form edit). Tidak dikirim = isi lama dibiarkan.
      if (Object.prototype.hasOwnProperty.call(b, 'gelombang')) {
        const g = String(b.gelombang ?? '').replace(/\s+/g, ' ').trim();
        if (g) {
          // Boleh: nama gelombang yang disetting Admin, atau isi yang SUDAH tersimpan di data ini (mis. gelombang lama yang sudah dihapus dari setting).
          const names = normalizeWaves((await getSettings()).registration_waves).map((w) => w.name);
          let ok = names.includes(g);
          if (!ok) {
            const { data: cur } = await db().from('registrants').select('gelombang').eq('id', params.id).maybeSingle();
            ok = cur?.gelombang === g;
          }
          if (!ok) return NextResponse.json({ error: 'Gelombang tidak valid.', errors: { gelombang: 'Pilih gelombang dari daftar' } }, { status: 422 });
        }
        patch.gelombang = g || null;
      }
      break;
    }
    default:
      return NextResponse.json({ error: 'Aksi tidak dikenal.' }, { status: 400 });
  }

  // Kolom opsional (gelombang = migrasi 009, bansos = migrasi 014): bila belum ada, simpan perubahan lain dulu agar edit tidak macet.
  // Khusus bansos yang BERISI data, jangan dibuang diam-diam: kembalikan petunjuk menjalankan migrasi.
  const work = { ...patch };
  let saved = null;
  let error = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    ({ data: saved, error } = await db().from('registrants').update({ ...work, updated_at: now }).eq('id', params.id).select().maybeSingle());
    if (!error) break;
    const msg = error.message || '';
    if ('gelombang' in work && /gelombang/.test(msg)) { delete work.gelombang; continue; }
    if ('is_bansos' in work && /bansos/.test(msg)) {
      if (work.is_bansos) {
        return NextResponse.json({ error: 'Database belum diperbarui: jalankan supabase/migrations/014_bansos.sql di Supabase SQL Editor.' }, { status: 500 });
      }
      delete work.is_bansos; delete work.bansos_types; continue;
    }
    break;
  }
  if (error) {
    if (error.code === '23505') {
      const { data: dup } = await db().from('registrants')
        .select('nama_siswa,registration_id,program_kelas,created_at').eq('nik_siswa', patch.nik_siswa).maybeSingle();
      return NextResponse.json({ error: 'NIK_DUPLICATE', duplicate: dup }, { status: 409 });
    }
    console.error('PATCH /api/registrants:', error);
    const hint = /nik_wali/.test(error.message || '') ? ' Database belum diperbarui: jalankan supabase/migrations/001_nik_wali_favicon.sql di Supabase SQL Editor.' : '';
    return NextResponse.json({ error: `Gagal memperbarui data.${hint}` }, { status: 500 });
  }
  if (!saved) return NextResponse.json({ error: 'Data tidak ditemukan.' }, { status: 404 });
  return NextResponse.json({ registrant: saved });
}

// Hapus PERMANEN — ADMIN dan PENANGGUNG JAWAB (untuk data spam / bekas percobaan). Guru hanya bisa mengarsipkan (PATCH action 'cancel').
export async function DELETE(_req, { params }) {
  const auth = await requireUser(['ADMIN', 'PENANGGUNG_JAWAB']);
  if (auth.error) {
    const msg = auth.status === 403 ? 'Hanya Admin dan Penanggung Jawab yang dapat menghapus data. Gunakan Arsip untuk menyingkirkan data.' : auth.error;
    return NextResponse.json({ error: msg }, { status: auth.status });
  }
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: 'ID data tidak valid.' }, { status: 400 });

  const { data, error } = await db().from('registrants').delete().eq('id', params.id).select('id,registration_id,nama_siswa');
  if (error) {
    console.error('DELETE /api/registrants:', error);
    return NextResponse.json({ error: 'Gagal menghapus data.' }, { status: 500 });
  }
  if (!data || data.length === 0) return NextResponse.json({ error: 'Data tidak ditemukan atau sudah dihapus.' }, { status: 404 });
  console.info(`[AUDIT] ${auth.user.username} menghapus permanen ${data[0].registration_id} (${data[0].nama_siswa})`);
  return NextResponse.json({ ok: true, deleted: data[0].id });
}
