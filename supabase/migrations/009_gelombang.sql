-- Jalankan SEKALI di Supabase > SQL Editor.
-- Kolom Gelombang pada data pendaftar (tampil di Rekap, sebelum kolom Aksi).
-- Berisi NAMA gelombang (teks) saat data masuk, sesuai jadwal yang disetting Admin. Disimpan sebagai salinan teks,
-- jadi TIDAK ikut berubah bila jadwal/nama gelombang diubah Admin atau data diedit. Hanya berubah bila Guru/Admin
-- memilihnya manual lewat dropdown di halaman Edit.
alter table registrants add column if not exists gelombang text;

-- OPSIONAL (hapus tanda -- bila ingin): isi data LAMA yang masih kosong berdasarkan waktu daftar (created_at)
-- terhadap jadwal gelombang yang tersimpan sekarang. Data yang tidak jatuh pada gelombang mana pun dibiarkan kosong.
-- update registrants r
--    set gelombang = (
--      select e->>'name'
--        from school_settings s, jsonb_array_elements(s.registration_waves) e
--       where s.id = 1
--         and r.created_at >= (e->>'open_at')::timestamptz
--         and r.created_at <  (e->>'close_at')::timestamptz
--       limit 1)
--  where r.gelombang is null;
