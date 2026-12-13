-- Persyaratan Bansos: penanda + daftar jenis bansos per pendaftar, serta daftar pilihan jenis bansos yang bisa
-- ditambah/dikurangi oleh Admin dan Penanggung Jawab. Jalankan sekali di Supabase SQL Editor.

alter table registrants
  add column if not exists is_bansos boolean not null default false;
alter table registrants
  add column if not exists bansos_types jsonb not null default '[]'::jsonb;

alter table school_settings
  add column if not exists bansos_options jsonb not null default '["PKH","BPNT/SEMBAKO","PBI-JK","PIP/KIP","ATENSI"]'::jsonb;

comment on column registrants.bansos_types is 'Daftar nama jenis bansos yang dipilih (salinan teks, tidak berubah walau daftar pilihan diubah Admin).';
comment on column school_settings.bansos_options is 'Daftar pilihan jenis bansos (array teks) yang dikelola Admin / Penanggung Jawab.';
