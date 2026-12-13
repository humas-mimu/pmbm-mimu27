# PMBM — MI Terpadu Manba'ul 'Ulum Buntaran

Website Penerimaan Murid Baru Madrasah (Next.js + Supabase). Bisa di-hosting **gratis** tanpa domain sendiri
(alamat otomatis seperti `pmbm-manbaul-ulum.vercel.app`).

**Jalur pendaftaran ditentukan otomatis oleh sesi login:**
- Formulir ada di `/daftar` (beranda `/` berisi alur pendaftaran). Dibuka tanpa login → `ONLINE` (ID `ONMB-26AM-K7M4`)
- Formulir dibuka saat Admin/Guru login → `OFFLINE` (ID `OFMB-26AM-K7M4`) + checklist berkas

> **Sudah pernah menjalankan `schema.sql` versi lama?** Jalankan sekali, berurutan, di Supabase SQL Editor:
> `supabase/migrations/001_nik_wali_favicon.sql` (kolom NIK Wali & Favicon) dan `supabase/migrations/002_social_links.sql` (konten sosmed Beranda).
> Lalu jalankan juga `supabase/migrations/003_ukuran_seragam.sql` (fitur Ukuran Seragam). Instalasi baru cukup `schema.sql`.
> Migrasi lain, jalankan berurutan bila belum: `004_footer_sosmed.sql` (tautan Instagram/TikTok footer) dan `005_jadwal_gelombang.sql` (jadwal gelombang pendaftaran).
> Jalankan juga `supabase/migrations/006_token_version.sql` (pencabutan sesi login) bila database dibuat sebelum versi ini.
> Jalankan juga `supabase/migrations/007_rate_limit.sql` (pembatas percobaan terdistribusi). Tanpa migrasi ini situs tetap jalan, tetapi pembatas hanya berlaku per-instance (di log muncul peringatan `[ratelimit]`).
> Jalankan juga `supabase/migrations/008_must_change_password.sql` (wajib ganti password saat login pertama). Tanpa migrasi ini situs tetap jalan, tetapi tidak ada paksaan ganti password. Migrasi ini juga menandai akun `admin` yang masih memakai password bawaan.
> Jalankan juga `supabase/migrations/014_bansos.sql` (persyaratan **Bansos** + daftar jenis bansos yang bisa diubah Admin / Penanggung Jawab). Tanpa migrasi ini situs tetap jalan, tetapi data Bansos tidak bisa disimpan (muncul petunjuk menjalankan migrasi).
> Jalankan juga `supabase/migrations/015_payment_void.sql` (koreksi pembayaran di menu Pelunasan: **pembatalan transaksi** dengan alasan, konfirmasi sebelum simpan, nominal = sisa tagihan otomatis tercatat **LUNAS**). **Wajib** dijalankan: tanpa migrasi ini pencatatan pembayaran gagal karena fungsi database berubah.

## A. Siapkan database (Supabase, gratis)
1. Daftar di https://supabase.com → **New project** (catat password database, pilih region Singapore).
   Saat membuat proyek: **Enable Data API wajib dicentang**. Dua opsi di bawahnya (Grant API access / Enable RLS on new tables) bebas, schema.sql sudah mengatur hak akses dan RLS sendiri. **Connect GitHub tidak perlu** (opsional, tidak dipakai).
2. Buka **SQL Editor → New query**, tempel seluruh isi `supabase/schema.sql`, klik **Run**.
3. Buka **Project Settings → API**, salin:
   - **Project URL** → `SUPABASE_URL`
   - **service_role key** (rahasia!) → `SUPABASE_SERVICE_ROLE_KEY`

## B. Upload kode ke GitHub
1. Buat repository baru (disarankan **Private**) di https://github.com.
2. Upload seluruh isi folder ini (JANGAN upload file `.env`).

## C. Deploy ke Vercel (gratis)
1. Daftar di https://vercel.com dengan akun GitHub → **Add New → Project** → pilih repository tadi.
2. Pada **Environment Variables**, isi:
   | Nama | Nilai |
   |---|---|
   | `SUPABASE_URL` | dari langkah A |
   | `SUPABASE_SERVICE_ROLE_KEY` | dari langkah A |
   | `AUTH_SECRET` | string acak ≥ 32 karakter (mis. hasil `openssl rand -base64 32`) |
3. Klik **Deploy**. Selesai — alamat website muncul di Vercel. Nama subdomain bisa diubah di *Settings → Domains*.

## D. Login pertama
- Buka `/login` (tombol **Login** di navbar) → username `admin`, password `GantiSegera123!`
- Sistem **memaksa ganti password** saat login pertama (halaman `/ganti-password`); dashboard terkunci sampai password diganti.
- **Login dan ganti password SEKARANG JUGA, sebelum alamat situs dibagikan ke siapa pun.** Password bawaan bersifat publik; siapa pun yang login lebih dulu dapat mengambil alih akun admin.
- Isi menu **Settings** (logo, alamat, link grup WhatsApp, nomor panitia).
- Buat akun petugas (Admin, Penanggung Jawab, Guru, Koperasi, atau Keuangan) di menu *Akun Petugas*.

## E. Jaga database tetap aktif (penting!)
Database gratis Supabase dijeda bila ±1 minggu tanpa aktivitas. Agar aman:
1. Di GitHub: *Settings → Secrets and variables → Actions → Variables* → buat variabel `SITE_URL`
   berisi alamat website (contoh `https://pmbm-manbaul-ulum.vercel.app`, tanpa garis miring di akhir).
2. Workflow `.github/workflows/keepalive.yml` akan memanggil `/api/health` setiap 3 hari.
   (GitHub bisa menonaktifkan jadwal otomatis bila repo tidak ada aktivitas 60 hari — aktifkan lagi di tab *Actions*.)

## Menjalankan di komputer sendiri (opsional)
```
cp .env.example .env.local   # isi nilainya
npm install
npm run dev                   # http://localhost:3000
```

## Logo madrasah (dua cara)
1. **Upload** di menu *Settings* (lalu tekan *Simpan Pengaturan*), atau
2. **File di folder**: ganti `public/logo/madrasah.svg` (atau `madrasah.png`) dengan logo Anda. Untuk memakainya, tekan *Hapus* pada logo di Settings lalu simpan.
Urutan: logo upload → `public/logo/madrasah.svg` → `public/logo/madrasah.png` → huruf pertama nama madrasah.

## Beranda: Galeri Foto & Konten Media Sosial
- **Galeri foto kegiatan/prestasi**: taruh foto di `public/galery` (judul = nama file, awali angka untuk urutan). Tinggi semua foto sama, lebar mengikuti foto,
  geser otomatis tiap ±4,5 detik, tombol ◀ ▶ muncul saat kursor di atasnya. Detail: `public/galery/README.txt`. Hapus foto "Contoh" sebelum live.
  Daftar foto dibuat otomatis saat `npm run dev` / `npm run build` (juga di Vercel).
- **Konten Instagram / TikTok / YouTube**: menu akun → **Konten Sosmed** (Admin). Tempel link + isi *Deskripsi* (opsional); jenisnya dikenali otomatis.
  Tampil satu baris di Beranda: konten di kiri, deskripsi di kanan (saran 4–6 konten, maksimal 10). Konten harus publik.
  Link pendek TikTok (vm.tiktok.com) akan diikuti otomatis; bila gagal, pakai link lengkap.
  **Embed bisa gagal** (Instagram sering meminta login; TikTok kadang menampilkan "Player authentication failed"). Solusi: tombol **Edit** → matikan opsi embed,
  konten tampil sebagai *kartu tautan* yang pasti tampil. Instagram secara bawaan memakai kartu tautan. TikTok memakai embed resmi (embed.js) dan selalu ada tautan "Buka di TikTok".
- Galeri foto berputar tanpa putus (setelah foto terakhir langsung disusul foto pertama).

## Judul tab browser
Judul tab mengikuti halaman yang dibuka, formatnya `<Nama Menu> — PMBM` (mis. *Rekap Data — PMBM*). Halaman Beranda memakai nama madrasah. Judul Bukti Pendaftaran = nama file PDF (`Bukti Pendaftaran - NAMA - ID`). Untuk halaman baru, cukup tambahkan `export const metadata = { title: 'Nama Menu' };` di file `page.js`-nya.

## Rekap Data: cara menggeser tabel lebar
Kontrol geser muncul **hanya saat kursor berada di zonanya**: kursor di bagian **atas** tabel → scrollbar atas; di bagian **bawah** layar → scrollbar bawah
(menempel di dasar layar sehingga selalu terjangkau); di tepi **kanan** → tombol ▶ saja; di tepi **kiri** → tombol ◀ saja. Bisa juga lewat trackpad,
Shift + roda mouse, atau tombol panah keyboard (klik tabel dulu). Di layar sentuh semua kontrol selalu tampil.

## Ukuran Seragam
Menu **Ukuran Seragam** (tampil untuk **Admin, Penanggung Jawab, Guru & Koperasi**). Pilih ukuran Baju, Celana/Rok & Kaos Olahraga langsung di kolom tabel, isi Lain-lain bila perlu, lalu tekan **Simpan** — semua baris yang diedit tersimpan sekaligus (satu transaksi).
Klik di luar kolom input saat ada perubahan memunculkan panel *Simpan / Buang / Lanjut Mengedit*. Ada pencarian dan Export Excel/CSV.
Data otomatis tampil di tabel *Ukuran Seragam* pada **Bukti Pendaftaran** dan di hasil **Cek Pendaftaran** (hanya bila sudah diisi).
**Admin, Penanggung Jawab, dan Koperasi** dapat mengubah daftar jenis ukuran lewat tombol **Jenis Ukuran** (tambah/hapus/urutan), tanpa mengubah kode.

## Akun Petugas
Admin dapat membuat dan mengelola akun dengan lima role: **ADMIN**, **PENANGGUNG JAWAB**, **GURU**, **KOPERASI**, dan **KEUANGAN**. Admin dapat mengubah Nama, Username, dan Role (tombol **Edit**), mereset password, serta menonaktifkan akun. Role akun sendiri tidak dapat diturunkan. Akun KOPERASI dan KEUANGAN tidak diwajibkan reset password saat login pertama kali.

- **KOPERASI**: dapat melihat/mengelola Rekap Data tanpa arsip, pemulihan arsip, atau hapus; dapat mengatur ukuran seragam dan jenis ukuran; mendapat akses **Price**, **Pelunasan**, dan **Catat Pembayaran**; tidak dapat menginput Formulir.
- **KEUANGAN**: hanya melihat Pelunasan dan Rekap Data; tidak dapat mencatat pembayaran atau mengubah data; pada Rekap hanya tersedia aksi Cetak; halaman Formulir dapat dibuka tetapi input dibatasi.
- **PENANGGUNG JAWAB**: memiliki kewenangan seperti ADMIN pada Dashboard, Formulir, Rekap Data (termasuk edit, arsip/pulihkan, hapus permanen), Ukuran Seragam, Price, Pelunasan/Catat Pembayaran, Konten Sosmed, dan Settings. Role ini **tidak dapat membuka atau menggunakan Akun Petugas**; halaman dan API manajemen akun tetap khusus ADMIN.
- **ADMIN/GURU**: mengikuti kewenangan yang sudah berlaku sebelum role tambahan.

## Rekomendasi Asal Sekolah
Daftar ada di `public/data/sekolah.txt` (satu nama sekolah per baris). Tambah/ubah barisnya sesuai kebutuhan lalu deploy ulang.
Saat mengetik, daftar yang mengandung huruf tersebut muncul; bila tidak ada, pendaftar bebas mengetik sendiri.

## Favicon & QR Code
- Favicon bisa di-upload di Settings, atau ganti file `public/favicon.svg` (lihat `public/logo/README.txt`).
- Bukti Pendaftaran memuat QR Code yang otomatis berisi *Link Grup WhatsApp* dari Settings.

## Alamat bertingkat (Jawa Timur)
Pilihan Kabupaten/Kota → Kecamatan → Desa memakai data resmi Kemendagri (Kepmendagri 300.2.2-2138 Tahun 2025, sumber: github.com/cahyadsn/wilayah, lisensi MIT)
yang sudah disertakan di folder `public/wilayah/` (38 kab/kota, 666 kecamatan, 8.494 desa, lengkap dengan kode pos). Tidak membutuhkan layanan luar.
Kolom Kabupaten/Kota, Kecamatan, dan Desa memberi **rekomendasi saat mengetik** (cukup ketik sebagian nama), dan boleh diisi manual bila tidak ada di daftar atau di luar Jawa Timur.

## Catatan keamanan
- Database dikunci (RLS tanpa policy); seluruh akses lewat server memakai service role key — **jangan pernah** membagikan key ini.
- Cek Pendaftaran publik memakai **NIK siswa + soal pengaman bergambar** (tanpa akun/kunci pihak ketiga) dan dibatasi 10 percobaan/menit per IP. Soal dibuat server (`lib/captcha.js`) dan dipilih acak dari dua sistem: **kode warna** (legenda lingkaran berwarna berisi angka 1–9, satu contoh terisi, lalu jumlahkan 2–3 lingkaran berwarna) dan **isi kotak kosong** (mis. `30 − ▢ = 26`; bentuk: `a+?`, `?+b`, `a−?`, `?−b`, `a×?`). Gambar berupa SVG dengan angka digambar sebagai garis, posisi/kemiringan/warna digeser tiap kali. Token bertanda tangan HMAC dengan `AUTH_SECRET` (jawaban tidak ada di token), berlaku 10 menit, **satu soal = satu percobaan**. Soal ini hanya menahan bot sederhana; siapa pun yang tahu NIK anak dapat melihat data yang tampil (nama, TTL, asal sekolah, nama ortu, status berkas, ukuran seragam, no. HP tersamarkan). NIK orang tua & alamat tidak pernah dikirim (`cekRegistrant` di `lib/utils.js`). Bila `AUTH_SECRET` berganti, soal yang sedang tampil otomatis tidak berlaku (halaman memuat soal baru). Palet warna: tersedia tombol ganti soal dan tautan WhatsApp panitia untuk pengguna yang kesulitan membedakan warna.
- Input formulir dibatasi di server (`MAX_LEN` di `lib/validate.js`, dipakai juga sebagai `maxLength` di formulir): nama 100, alamat jalan 150, kota/kecamatan/desa/tempat lahir 60 karakter; karakter kontrol & tak terlihat dibuang; body permintaan publik dibatasi (register 16 KB, cek/login 2 KB → HTTP 413).
- Ekspor CSV mengawali sel yang diawali `= + - @` (tab/CR) dengan tanda `'` agar tidak dibaca Excel sebagai rumus. XLSX tidak terpengaruh (sel selalu teks).
- Pembatas percobaan (login, cek pendaftaran, cek NIK, daftar) disimpan di database (tabel `rate_limits`, fungsi `rate_hit`), jadi berlaku lintas instance serverless. Batas: login 10/menit per IP; daftar 15/menit; cek 10/menit; cek NIK 30/menit.
- Penguncian login: 5 kegagalan/15 menit per (akun + IP) dan 30 kegagalan/jam per akun (semua IP). Kegagalan dihitung sama untuk akun yang tidak ada, jadi tidak membocorkan keberadaan akun. Konsekuensi: orang lain dapat mengunci login satu akun sementara (maks. 1 jam) dengan sengaja gagal dari banyak IP; sesi yang sudah login tidak terpengaruh. Ubah angkanya di `app/api/auth/login/route.js`.
- IP klien dibaca dari `x-vercel-forwarded-for` / `x-real-ip` (diisi platform), lalu entri PALING KANAN `x-forwarded-for`. Di Vercel ini aman. Bila di-host sendiri di belakang nginx, set `proxy_set_header X-Real-IP $remote_addr;` agar klien tidak bisa memalsukan IP. Banyak pengguna di satu Wi-Fi? Naikkan `RATE_LIMIT_MULTIPLIER` (lihat `.env.example`).
- Formulir pendaftaran punya honeypot (kolom tersembunyi `kontak_alt`); bila terisi, pendaftaran ditolak.
- Wajib ganti password (`must_change_password`): akun baru ADMIN/GURU/PENANGGUNG JAWAB buatan Admin harus membuat password baru saat login pertama; KOPERASI/KEUANGAN tidak diwajibkan reset saat login pertama. Guru yang passwordnya direset Admin harus membuat password baru saat login berikutnya. Reset password Admin lain/diri sendiri tidak memaksa ulang. Selama belum diganti, akun itu dianggap belum login (dashboard, API staf, dan mode petugas di formulir terkunci). Password baru: min. 8 karakter, bukan username, bukan password umum/bawaan; berhasil ganti = sesi di perangkat lain dicabut. Guru yang sudah ada sebelum fitur ini tidak dipaksa; untuk memaksa semuanya: `update users set must_change_password = true where role = 'GURU';`
- Format ID: `<JALUR>-<tahun><inisial 2 huruf>-<kode acak 4>`. Inisial = huruf pertama dua kata depan nama (1 kata: dua huruf pertama). Kode acak (tanpa I/L/O/U) adalah bagian yang dirahasiakan; ID tidak berubah walau nama diedit. ID lama `ONMB-26001` tetap diterima. Tabel `counters`/`next_seq` tidak dipakai lagi (dibiarkan).
- Modal "NIK sudah terdaftar" (sesuai PRD) menampilkan nama, ID, program, dan waktu daftar bagi siapa pun yang mengetik NIK tersebut.
  Bila dirasa terlalu terbuka, ubah `app/api/check-nik/route.js`.
- Unduh/backup data berkala lewat tombol **Export Excel / CSV** (tersedia untuk Admin, Penanggung Jawab, Guru, dan Koperasi). Hanya pendaftar **aktif** yang diekspor (arsip tidak ikut); kolom NIK, No. HP, RT, RW, dan Kode Pos berformat *Text* di Excel.
- **Tahun Ajaran** dihitung otomatis dari tanggal pendaftaran: Agustus–Desember → tahun ajaran berikutnya (Nov 2026 = 2027/2028); Januari–Juli → tahun berjalan (Jan 2027 = 2027/2028).
- Password akun disimpan terenkripsi satu arah (tidak bisa dilihat kembali). Lupa password → *Akun Petugas → Reset Password* (password baru ditampilkan sekali dan bisa disalin).


### Fitur Price dan Pelunasan

Setelah database versi sebelumnya aktif, jalankan `supabase/migrations/010_price_and_payments.sql` di Supabase SQL Editor. Migrasi ini menambahkan konfigurasi harga, snapshot tagihan, riwayat transaksi pembayaran, dan fungsi pencatatan pembayaran yang aman terhadap request bersamaan.

## Price dan Pelunasan
- Menu **Price** (Admin, Penanggung Jawab, dan Koperasi) menyimpan harga Laki-laki dan Perempuan secara terpisah. Kelompok harga ukuran dapat ditentukan sendiri dan pilihan ukurannya mengikuti daftar **Jenis Ukuran** pada menu Ukuran Seragam.
- Item seragam berpasangan memiliki harga **Atasan + Bawahan** yang dijumlahkan otomatis; setelan olahraga memakai kolom ukuran olahraga. Komponen tambahan (misalnya rompi/jilbab) juga memiliki kelompok harga per ukuran sendiri dan mengikuti **ukuran atasan/ukuran baju** pendaftar; kelompoknya dapat berbeda dari kelompok harga atasan seragam. Item dan harga perlengkapan dapat ditambah, diubah, atau dihapus.
- Menu **Pelunasan** menampilkan pendaftar berstatus `ACTIVE`, dengan aksi preview A4, cetak A4, dan catat pembayaran. Admin, Penanggung Jawab, Guru, dan Koperasi dapat mencatat pembayaran; Keuangan hanya dapat melihat dan mencetak. Pembayaran `BAYAR` menerima nominal sebagian, sedangkan `LUNAS` otomatis mencatat sisa tagihan. Riwayat transaksi menyimpan nama petugas.
- Jalankan `supabase/migrations/010_price_and_payments.sql` pada database yang sudah berjalan. Untuk instalasi baru, gunakan `supabase/schema.sql` terbaru.
- Harga seragam dari PDF acuan hanya berupa harga satu set; PDF tidak memisahkan nominal atasan dan bawahan. Karena itu konfigurasi harga atasan/bawahan harus diisi Admin melalui menu Price sebelum tagihan bisa dibayar. Harga perlengkapan awal mengikuti daftar PDF acuan tahun pelajaran 2027/2028.
- Tagihan yang belum pernah dibayar mengikuti konfigurasi Price terbaru. Snapshot rincian tagihan dikunci secara atomik saat pembayaran pertama berhasil dicatat; pembayaran berikutnya, preview, dan cetak memakai snapshot yang sama. Jadi membuka atau mencetak halaman saja tidak mengunci harga.


### Role KOPERASI, KEUANGAN, dan PENANGGUNG JAWAB (database lama)

Untuk database yang sudah berjalan (termasuk yang sebelumnya menjalankan migration 011), jalankan `supabase/migrations/012_penanggung_jawab_role.sql` satu kali melalui Supabase SQL Editor. Migration ini memperbarui batas nilai `users.role` agar menerima kelima role sekaligus. Untuk instalasi baru, `supabase/schema.sql` terbaru sudah mencakup kelima role; tidak perlu menjalankan migration 012 secara terpisah.


### Kelompok Harga Komponen Tambahan (V13)

Untuk database Supabase yang sudah memakai aplikasi versi sebelumnya (V12 atau lebih lama), jalankan satu kali:

```sql
-- supabase/migrations/013_price_component_groups.sql
```

Migration ini menambahkan kolom JSONB `school_settings.price_component_groups` sebagai penyimpanan khusus kelompok ukuran dan harga komponen tambahan (misalnya rompi dan jilbab). Setelah migration berhasil, deploy source code V13. Untuk instalasi database baru, cukup jalankan `supabase/schema.sql` versi V13.
