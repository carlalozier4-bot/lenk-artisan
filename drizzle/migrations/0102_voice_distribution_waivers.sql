-- Appliquée via Supabase (apply_migration 0102_voice_distribution_waivers).
--  * voice_distribute : le dirigeant distribue des commandes de la réserve de l'entreprise à des salariés / sous-traitants (atomique, sans nouveau paiement).
--  * voice_waiver_requests + keep_waiver : un chef d'équipe qui veut donner au-delà de son quota de 25 % demande l'autorisation du dirigeant ; l'accord abaisse son quota.
alter table public.voice_user_credits add column if not exists keep_waiver integer not null default 0 check (keep_waiver >= 0);

create table if not exists public.voice_waiver_requests (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  leader_user uuid not null,
  leader_name text not null default '',
  qty integer not null check (qty between 1 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid, decided_at timestamptz, note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.voice_waiver_requests enable row level security;
revoke all on public.voice_waiver_requests from anon, authenticated;
grant all on public.voice_waiver_requests to service_role;

create or replace function public.voice_transfer(_company uuid, _from uuid, _to uuid, _command text, _qty int, _members uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bal int; rec int; wv int; keep int; room int; sum_members int; n int; lvl int; mine int; allowed int;
begin
  if _qty is null or _qty < 1 or _from = _to then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if _command <> 'report' then return jsonb_build_object('ok', false, 'reason', 'command'); end if;
  if _members is null or not (_to = any(_members)) then return jsonb_build_object('ok', false, 'reason', 'member'); end if;
  select credits, received, keep_waiver into bal, rec, wv from public.voice_user_credits where company_id = _company and user_id = _from and command = _command for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none', 'max', 0); end if;
  keep := greatest(0, ceil(rec * 0.25) - wv);
  room := greatest(0, bal - keep);
  n := array_length(_members, 1);
  select coalesce(sum(credits), 0) into sum_members from public.voice_user_credits where company_id = _company and command = _command and user_id = any(_members);
  select coalesce(credits, 0) into mine from public.voice_user_credits where company_id = _company and command = _command and user_id = _to;
  lvl := ceil((room + sum_members)::numeric / n);
  allowed := least(room, greatest(0, lvl - coalesce(mine, 0)));
  if _qty > allowed then return jsonb_build_object('ok', false, 'reason', case when room = 0 then 'floor' else 'fair' end, 'max', allowed, 'keep', keep, 'level', lvl); end if;
  update public.voice_user_credits set credits = credits - _qty where company_id = _company and user_id = _from and command = _command;
  insert into public.voice_user_credits (company_id, user_id, command, credits, received) values (_company, _to, _command, _qty, _qty)
    on conflict (company_id, user_id, command) do update set credits = public.voice_user_credits.credits + excluded.credits, received = public.voice_user_credits.received + excluded.received;
  insert into public.voice_transfers (company_id, from_user, to_user, command, qty) values (_company, _from, _to, _command, _qty);
  return jsonb_build_object('ok', true, 'left', bal - _qty);
end $$;

-- items : [{userId, command, qty}] ; la réserve doit couvrir le total de chaque commande.
create or replace function public.voice_distribute(_company uuid, _items jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cmd text; need int; have int; it jsonb;
begin
  for cmd in select distinct (e->>'command') from jsonb_array_elements(_items) e loop
    select coalesce(sum((e->>'qty')::int), 0) into need from jsonb_array_elements(_items) e where e->>'command' = cmd;
    select credits into have from public.voice_credits where company_id = _company and command = cmd for update;
    if have is null or have < need then return jsonb_build_object('ok', false, 'reason', 'insufficient', 'command', cmd, 'available', coalesce(have, 0)); end if;
  end loop;
  for it in select * from jsonb_array_elements(_items) loop
    update public.voice_credits set credits = credits - (it->>'qty')::int where company_id = _company and command = it->>'command';
    insert into public.voice_user_credits (company_id, user_id, command, credits, received) values (_company, (it->>'userId')::uuid, it->>'command', (it->>'qty')::int, (it->>'qty')::int)
      on conflict (company_id, user_id, command) do update set credits = public.voice_user_credits.credits + excluded.credits, received = public.voice_user_credits.received + excluded.received;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.voice_decide_waiver(_id uuid, _company uuid, _approve boolean, _by uuid, _note text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare w public.voice_waiver_requests; rec int;
begin
  select * into w from public.voice_waiver_requests where id = _id and company_id = _company for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown'); end if;
  if w.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'done'); end if;
  if _approve then
    select received into rec from public.voice_user_credits where company_id = _company and user_id = w.leader_user and command = 'report';
    update public.voice_user_credits set keep_waiver = least(ceil(coalesce(rec, 0) * 0.25)::int, keep_waiver + w.qty) where company_id = _company and user_id = w.leader_user and command = 'report';
  end if;
  update public.voice_waiver_requests set status = case when _approve then 'approved' else 'rejected' end, decided_by = _by, decided_at = now(), note = coalesce(_note, '') where id = _id;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.voice_transfer(uuid, uuid, uuid, text, int, uuid[]), public.voice_distribute(uuid, jsonb), public.voice_decide_waiver(uuid, uuid, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.voice_transfer(uuid, uuid, uuid, text, int, uuid[]), public.voice_distribute(uuid, jsonb), public.voice_decide_waiver(uuid, uuid, boolean, uuid, text) to service_role;
