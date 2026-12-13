-- Koreksi pembayaran di menu Pelunasan:
--  1) Transaksi yang salah dapat DIBATALKAN (void) dengan alasan wajib; riwayat tetap tersimpan sebagai jejak audit.
--  2) Pembayaran lewat menu Bayar yang nominalnya tepat sama dengan sisa tagihan otomatis dicatat sebagai LUNAS.
--  3) Pencatatan menolak bila sisa tagihan di layar petugas sudah tidak sama dengan sisa di database.
-- Jalankan sekali di Supabase SQL Editor (setelah migrasi 010).

alter table payment_transactions add column if not exists voided_at timestamptz;
alter table payment_transactions add column if not exists voided_by_user_id uuid references users(id) on delete set null;
alter table payment_transactions add column if not exists voided_by_name text;
alter table payment_transactions add column if not exists void_reason text;
alter table payment_transactions drop constraint if exists payment_transactions_void_reason_check;
alter table payment_transactions add constraint payment_transactions_void_reason_check
  check (voided_at is null or void_reason is not null);

-- Tanda tangan fungsi berubah (parameter p_expected_remaining), hapus versi lama agar tidak ada dua versi.
drop function if exists record_pmbm_payment(uuid,bigint,text,uuid,text,jsonb);

create or replace function record_pmbm_payment(
  p_registrant_id uuid,
  p_amount bigint,
  p_payment_type text,
  p_received_by_user_id uuid,
  p_received_by_name text,
  p_snapshot jsonb default null,
  p_expected_remaining bigint default null   -- sisa tagihan yang dilihat petugas di layar; ditolak bila sudah berubah
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reg registrants%rowtype;
  v_bill registrant_bills%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_amount bigint;
  v_type text;
  v_payment_id uuid;
begin
  select * into v_reg from registrants where id = p_registrant_id for update;
  if not found or v_reg.status <> 'ACTIVE' then
    raise exception 'Pendaftar tidak ditemukan atau tidak aktif.' using errcode = 'P0001';
  end if;

  if p_payment_type is null or p_payment_type not in ('BAYAR','LUNAS') then
    raise exception 'Jenis pembayaran tidak valid.' using errcode = 'P0001';
  end if;

  select * into v_bill from registrant_bills where registrant_id = p_registrant_id for update;
  if not found then
    if p_snapshot is null then
      raise exception 'Snapshot tagihan belum tersedia.' using errcode = 'P0001';
    end if;
    insert into registrant_bills (
      registrant_id, registration_id, jenis_kelamin, sizes, details,
      uniform_total, equipment_total, grand_total
    ) values (
      p_registrant_id,
      v_reg.registration_id,
      v_reg.jenis_kelamin,
      coalesce(p_snapshot->'sizes', '{}'::jsonb),
      coalesce(p_snapshot->'details', '{}'::jsonb),
      (p_snapshot->>'uniform_total')::bigint,
      (p_snapshot->>'equipment_total')::bigint,
      (p_snapshot->>'grand_total')::bigint
    ) on conflict (registrant_id) do nothing;
    select * into v_bill from registrant_bills where registrant_id = p_registrant_id for update;
  end if;

  -- Transaksi yang sudah DIBATALKAN (voided_at terisi) tidak dihitung.
  select coalesce(sum(amount), 0) into v_paid
    from payment_transactions where bill_id = v_bill.id and voided_at is null;
  v_remaining := v_bill.grand_total - v_paid;
  if v_remaining <= 0 then
    raise exception 'Tagihan sudah lunas.' using errcode = 'P0001';
  end if;

  if p_expected_remaining is not null and p_expected_remaining <> v_remaining then
    raise exception 'Sisa tagihan sudah berubah (ada pembayaran atau pembatalan lain). Muat ulang halaman lalu periksa kembali.' using errcode = 'P0001';
  end if;

  if p_payment_type = 'LUNAS' then
    v_amount := v_remaining;
  else
    v_amount := p_amount;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Nominal pembayaran harus lebih dari Rp0.' using errcode = 'P0001';
    end if;
    if v_amount > v_remaining then
      raise exception 'Nominal melebihi sisa tagihan.' using errcode = 'P0001';
    end if;
  end if;

  -- Nominal yang tepat sama dengan sisa tagihan selalu dicatat sebagai LUNAS (meski dipilih lewat menu Bayar).
  v_type := case when v_amount = v_remaining then 'LUNAS' else 'BAYAR' end;

  insert into payment_transactions (
    bill_id, registrant_id, amount, payment_type, received_by_user_id, received_by_name
  ) values (
    v_bill.id, p_registrant_id, v_amount, v_type,
    p_received_by_user_id, coalesce(nullif(trim(p_received_by_name), ''), 'Petugas')
  ) returning id into v_payment_id;

  update registrant_bills set updated_at = now() where id = v_bill.id;

  return jsonb_build_object(
    'bill_id', v_bill.id,
    'payment_id', v_payment_id,
    'payment_type', v_type,
    'payment_amount', v_amount,
    'total_paid', v_paid + v_amount,
    'remaining', v_remaining - v_amount,
    'grand_total', v_bill.grand_total
  );
end;
$$;

-- Pembatalan (void) transaksi: baris TIDAK dihapus, hanya ditandai batal beserta siapa, kapan, dan alasannya,
-- lalu dikeluarkan dari total pembayaran. Memakai kunci pendaftar yang sama dengan pencatatan pembayaran.
create or replace function void_pmbm_payment(
  p_payment_id uuid,
  p_user_id uuid,
  p_user_name text,
  p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_tx payment_transactions%rowtype;
  v_bill registrant_bills%rowtype;
  v_paid bigint;
  v_reason text;
begin
  select * into v_tx from payment_transactions where id = p_payment_id;
  if not found then
    raise exception 'Transaksi pembayaran tidak ditemukan.' using errcode = 'P0001';
  end if;

  perform 1 from registrants where id = v_tx.registrant_id for update;
  select * into v_tx from payment_transactions where id = p_payment_id for update;

  if v_tx.voided_at is not null then
    raise exception 'Transaksi ini sudah dibatalkan.' using errcode = 'P0001';
  end if;

  v_reason := left(trim(coalesce(p_reason, '')), 300);
  if length(v_reason) < 3 then
    raise exception 'Alasan pembatalan wajib diisi (minimal 3 karakter).' using errcode = 'P0001';
  end if;

  update payment_transactions
     set voided_at = now(),
         voided_by_user_id = p_user_id,
         voided_by_name = coalesce(nullif(trim(p_user_name), ''), 'Petugas'),
         void_reason = v_reason
   where id = p_payment_id;

  update registrant_bills set updated_at = now() where id = v_tx.bill_id;

  select * into v_bill from registrant_bills where id = v_tx.bill_id;
  select coalesce(sum(amount), 0) into v_paid
    from payment_transactions where bill_id = v_tx.bill_id and voided_at is null;

  return jsonb_build_object(
    'payment_id', p_payment_id,
    'voided_amount', v_tx.amount,
    'total_paid', v_paid,
    'remaining', greatest(0, v_bill.grand_total - v_paid),
    'grand_total', v_bill.grand_total
  );
end;
$$;

revoke all on function record_pmbm_payment(uuid,bigint,text,uuid,text,jsonb,bigint) from public, anon, authenticated;
grant execute on function record_pmbm_payment(uuid,bigint,text,uuid,text,jsonb,bigint) to service_role;
revoke all on function void_pmbm_payment(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function void_pmbm_payment(uuid,uuid,text,text) to service_role;
