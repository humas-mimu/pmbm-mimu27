-- Konfigurasi harga seragam/perlengkapan dan pencatatan pembayaran PMBM.
-- Jalankan di Supabase SQL Editor setelah migrasi 001–009.

alter table school_settings
  add column if not exists price_config jsonb not null default '{}'::jsonb;

create table if not exists registrant_bills (
  id uuid primary key default gen_random_uuid(),
  registrant_id uuid not null unique references registrants(id) on delete cascade,
  registration_id text not null,
  jenis_kelamin text not null check (jenis_kelamin in ('LAKI-LAKI','PEREMPUAN')),
  sizes jsonb not null default '{}'::jsonb,
  details jsonb not null default '{}'::jsonb,
  uniform_total bigint not null check (uniform_total >= 0),
  equipment_total bigint not null check (equipment_total >= 0),
  grand_total bigint not null check (grand_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists registrant_bills_registration_idx on registrant_bills(registration_id);

create table if not exists payment_transactions (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references registrant_bills(id) on delete cascade,
  registrant_id uuid not null references registrants(id) on delete cascade,
  amount bigint not null check (amount > 0),
  payment_type text not null check (payment_type in ('BAYAR','LUNAS')),
  received_by_user_id uuid references users(id) on delete set null,
  received_by_name text not null,
  created_at timestamptz not null default now()
);
create index if not exists payment_transactions_bill_idx on payment_transactions(bill_id, created_at desc);
create index if not exists payment_transactions_registrant_idx on payment_transactions(registrant_id, created_at desc);

alter table registrant_bills enable row level security;
alter table payment_transactions enable row level security;
revoke all on registrant_bills from anon, authenticated;
revoke all on payment_transactions from anon, authenticated;
grant all on registrant_bills to service_role;
grant all on payment_transactions to service_role;

-- Satu pendaftar dikunci saat pembayaran dicatat sehingga dua petugas tidak bisa
-- secara bersamaan menerima pembayaran yang melampaui sisa tagihan.
create or replace function record_pmbm_payment(
  p_registrant_id uuid,
  p_amount bigint,
  p_payment_type text,
  p_received_by_user_id uuid,
  p_received_by_name text,
  p_snapshot jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reg registrants%rowtype;
  v_bill registrant_bills%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_amount bigint;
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

  select coalesce(sum(amount), 0) into v_paid
    from payment_transactions where bill_id = v_bill.id;
  v_remaining := v_bill.grand_total - v_paid;
  if v_remaining <= 0 then
    raise exception 'Tagihan sudah lunas.' using errcode = 'P0001';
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

  insert into payment_transactions (
    bill_id, registrant_id, amount, payment_type, received_by_user_id, received_by_name
  ) values (
    v_bill.id, p_registrant_id, v_amount, p_payment_type,
    p_received_by_user_id, coalesce(nullif(trim(p_received_by_name), ''), 'Petugas')
  ) returning id into v_payment_id;

  update registrant_bills set updated_at = now() where id = v_bill.id;

  return jsonb_build_object(
    'bill_id', v_bill.id,
    'payment_id', v_payment_id,
    'payment_amount', v_amount,
    'total_paid', v_paid + v_amount,
    'remaining', v_remaining - v_amount,
    'grand_total', v_bill.grand_total
  );
end;
$$;

revoke all on function record_pmbm_payment(uuid,bigint,text,uuid,text,jsonb) from public, anon, authenticated;
grant execute on function record_pmbm_payment(uuid,bigint,text,uuid,text,jsonb) to service_role;
