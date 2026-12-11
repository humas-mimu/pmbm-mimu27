-- Penyimpanan eksplisit kelompok ukuran dan harga untuk komponen tambahan
-- (misalnya ROMPI dan JILBAB), terpisah dari konfigurasi harga utama.
-- Jalankan satu kali pada database yang sudah memakai migration 010–012.

alter table public.school_settings
  add column if not exists price_component_groups jsonb not null default '{}'::jsonb;

comment on column public.school_settings.price_component_groups is
  'Kelompok harga komponen tambahan berdasarkan gender dan ID seragam; struktur JSONB { gender: { uniform_id: { name, groups: [{id, sizes, price}] } } }.';

grant select, insert, update on table public.school_settings to service_role;
