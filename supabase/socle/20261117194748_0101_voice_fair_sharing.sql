-- Socle LENK OS, migration 20261117194748 (0101_voice_fair_sharing), copiée depuis l'historique de la base BTP.
drop function if exists public.voice_transfer(uuid, uuid, uuid, text, int);
create or replace function public.voice_transfer(_company uuid, _from uuid, _to uuid, _command text, _qty int, _members uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare bal int; rec int; keep int; room int; sum_members int; n int; lvl int; mine int; allowed int;
begin
  if _qty is null or _qty < 1 or _from = _to then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if _command <> 'report' then return jsonb_build_object('ok', false, 'reason', 'command'); end if;
  if _members is null or not (_to = any(_members)) then return jsonb_build_object('ok', false, 'reason', 'member'); end if;
  select credits, received into bal, rec from public.voice_user_credits where company_id = _company and user_id = _from and command = _command for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'none', 'max', 0); end if;
  keep := ceil(rec * 0.25);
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
revoke all on function public.voice_transfer(uuid, uuid, uuid, text, int, uuid[]) from public, anon, authenticated;
grant execute on function public.voice_transfer(uuid, uuid, uuid, text, int, uuid[]) to service_role;
;
