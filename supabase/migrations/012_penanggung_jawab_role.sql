-- Tambahkan role PENANGGUNG_JAWAB (hak seperti ADMIN, tanpa akses Akun Petugas).
-- Jalankan sekali pada database yang sudah memiliki role KOPERASI dan KEUANGAN (migration 011).
begin;

alter table public.users drop constraint if exists users_role_check;
alter table public.users
  add constraint users_role_check
  check (role in ('ADMIN', 'GURU', 'KOPERASI', 'KEUANGAN', 'PENANGGUNG_JAWAB'));

commit;
