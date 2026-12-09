-- =====================================================================
-- PMBM MI Terpadu Manba'ul 'Ulum Buntaran — Skema Database (PostgreSQL / Supabase)
-- Jalankan SELURUH isi file ini di Supabase > SQL Editor > New query > Run
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

create table if not exists school_settings (
  id int primary key default 1 check (id = 1),
  school_name text not null default 'MI Terpadu Manba''ul ''Ulum Buntaran',
  school_address text not null default '',
  program_name text not null default 'PMBM (Penerimaan Murid Baru Madrasah)',
  logo_url text,                       -- data URL gambar (disimpan langsung, tanpa storage terpisah)
  favicon_url text,                    -- data URL favicon (opsional; kosong = pakai public/favicon.svg)
  social_links jsonb not null default '[]'::jsonb,  -- daftar konten Instagram/TikTok/YouTube di Beranda
  uniform_sizes jsonb not null default '["5","6","7","7+","8","S","S+","M","L","XL","XXL"]'::jsonb,  -- jenis ukuran seragam (diubah Admin)
  instagram_url text default 'https://www.instagram.com/mimu.buntaran',   -- footer "Kunjungi dan Follow" (kosong = disembunyikan)
  tiktok_url text default 'https://www.tiktok.com/@mimu.buntaran',
  whatsapp_group_link text,
  committee_whatsapp text not null default '6285163088163',
  registration_schedule_enabled boolean not null default false,   -- true = form online hanya bisa diisi saat ada gelombang yang dibuka
  registration_waves jsonb not null default '[]'::jsonb,           -- [{"name","open_at","close_at"}] (ISO UTC), diatur Admin di Settings
  updated_at timestamptz not null default now()
);
insert into school_settings (id) values (1) on conflict (id) do nothing;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  username text unique not null,
  password_hash text not null,
  role text not null default 'GURU' check (role in ('ADMIN','GURU')),
  is_active boolean not null default true,
  token_version int not null default 0,   -- dinaikkan untuk mencabut semua sesi login akun ini
  must_change_password boolean not null default false,   -- true = wajib ganti password sebelum memakai dashboard
  created_at timestamptz not null default now()
);

create table if not exists registrants (
  id uuid primary key default gen_random_uuid(),
  registration_id text unique not null,            -- ONMB-26AM-K7M4 / OFMB-26AM-K7M4 (jalur-tahun+inisial-kode acak). Data lama: ONMB-26001
  registration_type text not null check (registration_type in ('ONLINE','OFFLINE')),
  program_kelas text not null check (program_kelas in ('TAHFIDZ','NON-TAHFIDZ')),

  nama_siswa text not null,
  nik_siswa varchar(16) unique not null,
  tempat_lahir text not null,
  tanggal_lahir date not null,
  jenis_kelamin text not null check (jenis_kelamin in ('LAKI-LAKI','PEREMPUAN')),
  agama text not null,
  asal_sekolah text not null,

  rt varchar(5) not null,
  rw varchar(5) not null,
  jalan_dusun text not null,
  desa_kelurahan text not null,
  kecamatan text not null,
  kabupaten_kota text not null,
  kode_pos varchar(10) not null,

  nama_ayah text not null,
  nik_ayah varchar(16) not null,
  nama_ibu text not null,
  nik_ibu varchar(16) not null,
  wali_siswa text not null check (wali_siswa in ('AYAH','IBU','ORANG LAIN')),
  nama_wali_lain text,
  nik_wali varchar(16),                  -- diisi bila wali = ORANG LAIN
  no_hp_wali varchar(20) not null,

  is_akta_kelahiran boolean not null default false,
  is_ktp_ortu boolean not null default false,
  is_kk boolean not null default false,

  ukuran_baju text,                      -- ukuran seragam: Baju (atasan)
  ukuran_bawahan text,                   -- ukuran seragam: Celana/Rok
  ukuran_olahraga text,                  -- ukuran seragam: Kaos Olahraga
  ukuran_lain text,                      -- keterangan / lain-lain

  gelombang text,                        -- nama gelombang saat data masuk (salinan teks, tidak berubah walau jadwal diubah); bisa diubah manual lewat Edit

  status text not null default 'ACTIVE' check (status in ('ACTIVE','CANCELLED')),
  cancel_reason text,
  input_by_user_id uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists registrants_status_idx on registrants(status);
create index if not exists registrants_created_idx on registrants(created_at desc);

-- Penomoran urut ID pendaftaran (atomik, aman untuk pendaftar bersamaan)
create table if not exists counters (key text primary key, value int not null default 0);

create or replace function next_seq(p_key text) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into counters(key, value) values (p_key, 1)
  on conflict (key) do update set value = counters.value + 1
  returning value into v;
  return v;
end $$;
revoke all on function next_seq(text) from public, anon, authenticated;

-- Simpan ukuran seragam banyak siswa sekaligus (satu transaksi)
create or replace function save_uniform_sizes(p_items jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update registrants r
     set ukuran_baju      = nullif(btrim(i.ukuran_baju), ''),
         ukuran_bawahan   = nullif(btrim(i.ukuran_bawahan), ''),
         ukuran_olahraga  = nullif(btrim(i.ukuran_olahraga), ''),
         ukuran_lain      = nullif(btrim(i.ukuran_lain), ''),
         updated_at     = now()
    from jsonb_to_recordset(p_items) as i(id uuid, ukuran_baju text, ukuran_bawahan text, ukuran_olahraga text, ukuran_lain text)
   where r.id = i.id;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function save_uniform_sizes(jsonb) from public, anon, authenticated;

-- Pembatas percobaan (rate limit) terdistribusi untuk endpoint publik (login, cek, daftar, cek NIK)
create table if not exists rate_limits (
  key          text primary key,
  window_start timestamptz not null default now(),
  hits         int not null default 0
);

-- p_inc >= 1 : tambah hitungan (jendela tetap p_window detik); is_limited = hitungan melebihi p_limit.
-- p_inc  = 0 : hanya mengintip (tidak menambah, tidak membuat baris); is_limited = hitungan sudah mencapai p_limit.
create or replace function rate_hit(p_key text, p_window int, p_limit int, p_inc int default 1)
returns table (is_limited boolean, cur_hits int, retry_after int)
language plpgsql security definer set search_path = public as $$
declare r rate_limits%rowtype;
begin
  if p_inc <= 0 then
    select * into r from rate_limits where key = p_key;
    if not found or r.window_start <= now() - make_interval(secs => p_window) then
      return query select false, 0, 0;
      return;
    end if;
    return query select r.hits >= p_limit, r.hits,
      greatest(1, ceil(extract(epoch from (r.window_start + make_interval(secs => p_window) - now())))::int);
    return;
  end if;

  insert into rate_limits as t (key, window_start, hits) values (p_key, now(), p_inc)
  on conflict (key) do update set
    window_start = case when t.window_start <= now() - make_interval(secs => p_window) then now() else t.window_start end,
    hits         = case when t.window_start <= now() - make_interval(secs => p_window) then p_inc else t.hits + p_inc end
  returning t.* into r;

  -- bersih-bersih ringan: sesekali buang hitungan lama agar tabel tidak membengkak
  if random() < 0.02 then
    delete from rate_limits where window_start < now() - interval '1 day';
  end if;

  return query select r.hits > p_limit, r.hits,
    greatest(1, ceil(extract(epoch from (r.window_start + make_interval(secs => p_window) - now())))::int);
end $$;

revoke all on function rate_hit(text, int, int, int) from public, anon, authenticated;

-- KEAMANAN: aktifkan RLS tanpa policy => kunci publik (anon) tidak bisa membaca/menulis apa pun.
-- Seluruh akses data hanya lewat server Next.js memakai service role key.
alter table school_settings enable row level security;
alter table users            enable row level security;
alter table registrants      enable row level security;
alter table counters         enable row level security;
alter table rate_limits      enable row level security;

-- HAK AKSES API: hanya SERVER (service_role) yang boleh memakai tabel/fungsi ini; anon & authenticated tidak punya akses sama sekali.
-- Dibuat eksplisit agar tetap benar walau opsi "Grant API access to new tables automatically" dimatikan saat membuat proyek Supabase.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function next_seq(text) to service_role;
grant execute on function save_uniform_sizes(jsonb) to service_role;
grant execute on function rate_hit(text, int, int, int) to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- Akun Admin awal. Sistem MEMAKSA ganti password saat login pertama (must_change_password = true).
-- Segera login dan ganti password SEBELUM alamat situs dibagikan ke siapa pun.
--   username: admin      password: GantiSegera123!
insert into users (name, username, password_hash, role, must_change_password)
values ('Administrator', 'admin', extensions.crypt('GantiSegera123!', extensions.gen_salt('bf', 10)), 'ADMIN', true)
on conflict (username) do nothing;
