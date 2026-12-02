-- Managed models and prepaid credits. Replaces bring-your-own provider keys.
-- 1 credit = US$0.01 of retail price. Balances only change through
-- studio_credit_apply, which writes an append-only ledger row first and is
-- idempotent on (reason, ref), so webhook retries and replays never double-count.
--
-- Rollback: drop function studio_credit_apply; drop table studio_credit_ledger;
--           drop table studio_credit_accounts; then re-run the studio_provider_keys
--           block from 0001 if bring-your-own keys are needed again.

drop table if exists studio_provider_keys;

create table if not exists studio_credit_accounts (
  owner_id text primary key,
  balance bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists studio_credit_ledger (
  id bigint generated always as identity primary key,
  owner_id text not null,
  delta bigint not null check (delta <> 0),
  reason text not null check (reason in ('signup_grant', 'purchase', 'usage_model', 'usage_tool', 'refund', 'dispute', 'adjustment')),
  ref text not null check (char_length(ref) between 1 and 200),
  detail jsonb not null default '{}'::jsonb,
  balance_after bigint not null,
  created_at timestamptz not null default now(),
  unique (reason, ref)
);

create index if not exists studio_credit_ledger_owner on studio_credit_ledger (owner_id, created_at desc);

-- Applies one credit change exactly once. Returns the balance after it (or the
-- current balance when this (reason, ref) was already applied).
create or replace function studio_credit_apply(p_owner text, p_delta bigint, p_reason text, p_ref text, p_detail jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  new_balance bigint;
begin
  insert into studio_credit_accounts (owner_id) values (p_owner) on conflict (owner_id) do nothing;
  perform 1 from studio_credit_accounts where owner_id = p_owner for update;
  if exists (select 1 from studio_credit_ledger where reason = p_reason and ref = p_ref) then
    select balance into new_balance from studio_credit_accounts where owner_id = p_owner;
    return new_balance;
  end if;
  update studio_credit_accounts set balance = balance + p_delta, updated_at = now() where owner_id = p_owner returning balance into new_balance;
  insert into studio_credit_ledger (owner_id, delta, reason, ref, detail, balance_after) values (p_owner, p_delta, p_reason, p_ref, coalesce(p_detail, '{}'::jsonb), new_balance);
  return new_balance;
end;
$$;

revoke all on function studio_credit_apply(text, bigint, text, text, jsonb) from public, anon, authenticated;

alter table studio_credit_accounts enable row level security;
alter table studio_credit_ledger enable row level security;
