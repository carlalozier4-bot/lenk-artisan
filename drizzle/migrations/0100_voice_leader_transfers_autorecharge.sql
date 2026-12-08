-- Appliquée via Supabase (apply_migration 0100_voice_leader_transfers_autorecharge).
--  * voice_user_credits.received : total de commandes reçues (achat ou don) ; le chef d'équipe doit en garder 25 % pour lui.
--  * voice_transfer : un chef d'équipe redistribue à ses membres les commandes que le dirigeant lui a achetées (atomique, journalisé).
--  * voice_autorecharge : rachat automatique de commandes (seuil, pack, commandes, plafond mensuel, consentement du dirigeant).
--  * voice_orders.auto / status 'failed' : les rachats automatiques passent par le même registre de commandes que les achats manuels.
alter table public.voice_user_credits add column if not exists received integer not null default 0 check (received >= 0);
update public.voice_user_credits set received = credits where received = 0 and credits > 0;

create table if not exists public.voice_transfers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  from_user uuid not null, to_user uuid not null,
  command text not null check (command in ('client','report','quote')),
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now()
);
alter table public.voice_transfers enable row level security;
revoke all on public.voice_transfers from anon, authenticated;
grant all on public.voice_transfers to service_role;

create or replace function public.voice_transfer(_company uuid, _from uuid, _to uuid, _command text, _qty int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bal int; rec int; keep int; room int;
begin
  if _qty is null or _qty < 1 or _from = _to then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  select credits, received into bal, rec from public.voice_user_credits where company_id = _company and user_id = _from and command = _command for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none', 'max', 0); end if;
  keep := ceil(rec * 0.25);
  room := greatest(0, bal - keep);
  if _qty > room then return jsonb_build_object('ok', false, 'reason', 'floor', 'max', room, 'keep', keep); end if;
  update public.voice_user_credits set credits = credits - _qty where company_id = _company and user_id = _from and command = _command;
  insert into public.voice_user_credits (company_id, user_id, command, credits, received) values (_company, _to, _command, _qty, _qty)
    on conflict (company_id, user_id, command) do update set credits = public.voice_user_credits.credits + excluded.credits, received = public.voice_user_credits.received + excluded.received;
  insert into public.voice_transfers (company_id, from_user, to_user, command, qty) values (_company, _from, _to, _command, _qty);
  return jsonb_build_object('ok', true, 'left', bal - _qty);
end $$;

-- Les achats créditent aussi « received » (base du quota gardé par le chef d'équipe).
create or replace function public.voice_apply_order(_order uuid, _company uuid, _session text, _paid_cents integer) returns text
language plpgsql security definer set search_path = public as $$
declare o public.voice_orders; it jsonb;
begin
  select * into o from public.voice_orders where id = _order and company_id = _company for update;
  if not found then return 'unknown'; end if;
  if o.status = 'paid' then return 'already'; end if;
  if _paid_cents <> o.amount_cents then return 'amount_mismatch'; end if;
  for it in select * from jsonb_array_elements(o.items) loop
    if (it->>'userId') is null then
      insert into public.voice_credits (company_id, command, credits) values (_company, it->>'command', (it->>'credits')::int)
        on conflict (company_id, command) do update set credits = public.voice_credits.credits + excluded.credits;
    else
      insert into public.voice_user_credits (company_id, user_id, command, credits, received) values (_company, (it->>'userId')::uuid, it->>'command', (it->>'credits')::int, (it->>'credits')::int)
        on conflict (company_id, user_id, command) do update set credits = public.voice_user_credits.credits + excluded.credits, received = public.voice_user_credits.received + excluded.received;
    end if;
  end loop;
  update public.voice_orders set status = 'paid', stripe_session_id = _session, paid_at = now() where id = _order;
  return 'ok';
end $$;

alter table public.voice_orders add column if not exists auto boolean not null default false;
alter table public.voice_orders drop constraint if exists voice_orders_status_check;
alter table public.voice_orders add constraint voice_orders_status_check check (status in ('pending','paid','failed'));

create table if not exists public.voice_autorecharge (
  company_id uuid primary key references public.companies(id) on delete cascade,
  enabled boolean not null default false,
  threshold integer not null default 3 check (threshold between 1 and 100),
  pack text not null default 'v20' check (pack in ('v20','v120','v220')),
  commands text[] not null default array['client','report','quote'],
  monthly_cap_cents integer not null default 10000 check (monthly_cap_cents between 1000 and 100000),
  consent_at timestamptz,
  consent_by uuid,
  last_error text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.voice_autorecharge enable row level security;
revoke all on public.voice_autorecharge from anon, authenticated;
grant all on public.voice_autorecharge to service_role;

revoke all on function public.voice_transfer(uuid, uuid, uuid, text, int), public.voice_apply_order(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.voice_transfer(uuid, uuid, uuid, text, int), public.voice_apply_order(uuid, uuid, text, integer) to service_role;
