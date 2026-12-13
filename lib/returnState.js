// Menyimpan kondisi daftar (pencarian/filter) sesaat sebelum pindah ke halaman cetak, lalu memulihkannya SEKALI
// saat daftar dibuka lagi (tombol Kembali / Tutup / Back browser). Disimpan di sessionStorage = per tab, hilang bila tab ditutup.
const PREFIX = 'pmbm:return:';
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function saveReturnState(key, value) {
  try { sessionStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value })); } catch { /* storage penuh / diblokir: abaikan */ }
}

export function takeReturnState(key) {
  try {
    const raw = sessionStorage.getItem(PREFIX + key);
    if (!raw) return null;
    sessionStorage.removeItem(PREFIX + key);
    const { at, value } = JSON.parse(raw);
    return Date.now() - at <= MAX_AGE_MS ? value : null;
  } catch { return null; }
}
