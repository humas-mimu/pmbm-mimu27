import { db } from './supabase';

export const DEFAULT_BANSOS = ['PKH', 'BPNT/SEMBAKO', 'PBI-JK', 'PIP/KIP', 'ATENSI'];
export const BANSOS_MAX_ITEMS = 30;
export const BANSOS_MAX_LEN = 40;

// Nama jenis bansos: spasi dirapikan + HURUF KAPITAL (sama seperti data pendaftar lainnya).
export const normBansosName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, BANSOS_MAX_LEN);

// Array apa pun -> daftar nama bersih, tanpa duplikat (tanpa membedakan huruf besar/kecil), urutan dipertahankan.
export function normBansosList(arr) {
  const out = [];
  const seen = new Set();
  for (const v of Array.isArray(arr) ? arr : []) {
    const n = normBansosName(v);
    if (n && !seen.has(n)) { seen.add(n); out.push(n); }
  }
  return out.slice(0, BANSOS_MAX_ITEMS);
}

// Daftar pilihan dari database. Kolom belum ada (migrasi 014 belum dijalankan) / kosong -> daftar bawaan.
export async function getBansosOptions() {
  const { data, error } = await db().from('school_settings').select('bansos_options').eq('id', 1).maybeSingle();
  if (error) {
    if (!/bansos/.test(error.message || '')) console.error('getBansosOptions:', error.message);
    return DEFAULT_BANSOS;
  }
  return Array.isArray(data?.bansos_options) ? normBansosList(data.bansos_options) : DEFAULT_BANSOS;
}

// Validasi input bansos dari body request. Hasil: { patch } atau { error }.
// - is_bansos false  -> daftar jenis dikosongkan.
// - is_bansos true   -> minimal 1 jenis; setiap jenis harus ada di daftar pilihan Admin ATAU sudah tersimpan
//   pada data ini (mis. jenis lama yang sudah dihapus dari daftar), sama seperti aturan Gelombang.
export async function resolveBansos(body, currentTypes = []) {
  if (!body.is_bansos) return { patch: { is_bansos: false, bansos_types: [] } };
  const types = normBansosList(body.bansos_types);
  if (!types.length) return { error: 'Pilih minimal satu jenis Bansos.' };
  const allowed = new Set([...(await getBansosOptions()), ...normBansosList(currentTypes)]);
  const bad = types.find((t) => !allowed.has(t));
  if (bad) return { error: `Jenis Bansos "${bad}" tidak ada dalam daftar pilihan.` };
  return { patch: { is_bansos: true, bansos_types: types } };
}
