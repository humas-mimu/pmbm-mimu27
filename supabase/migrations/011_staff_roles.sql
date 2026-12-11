-- Tambahkan role KOPERASI dan KEUANGAN untuk akun petugas.
-- Jalankan sekali pada database lama yang sudah dibuat menggunakan schema/migration sebelumnya.
begin;

alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check
  check (role in ('ADMIN', 'GURU', 'KOPERASI', 'KEUANGAN'));

commit;
