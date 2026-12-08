-- Documentation : appliquée via MCP. Socle des commandes vocales : client_proposals.source/transcript (origine et texte dicté),
-- voice_credits (crédits dédiés par commande : client, compte rendu, devis), voice_authorize / voice_refund_credit (service_role uniquement).
-- Gratuités mensuelles provisoires (client 10, compte rendu 30, devis 10) dans voice_allowance : à fixer avec la grille tarifaire.
alter table public.client_proposals
  add column if not exists source text not null default 'manual' check (source in ('manual','voice')),
  add column if not exists transcript text not null default '';

create table if not exists public.voice_credits (
  company_id uuid not null references public.companies(id) on delete cascade,
  command text not null check (command in ('client','report','quote')),
  credits integer not null default 0 check (credits >= 0),
  primary key (company_id, command)
);
alter table public.voice_credits enable row level security;
revoke all on public.voice_credits from anon, authenticated;
grant all on public.voice_credits to service_role;

create or replace function public.voice_allowance(_command text) returns integer language sql immutable as
$$ select case _command when 'client' then 10 when 'report' then 30 when 'quote' then 10 else 0 end $$;

create or replace function public.voice_authorize(_company uuid, _command text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare used int; free int; got int; unl boolean;
begin
  select ai_unlimited into unl from public.companies where id = _company for update;
  if not found then return null; end if;
  free := public.voice_allowance(_command);
  select count(*) into used from public.ai_usage where company_id = _company and kind = 'voice_' || _command and created_at >= date_trunc('month', now());
  if coalesce(unl, false) or used < free then
    return jsonb_build_object('allowed', true, 'consumed_credit', false, 'used', used, 'allowance', free);
  end if;
  update public.voice_credits set credits = credits - 1 where company_id = _company and command = _command and credits > 0 returning credits into got;
  if found then
    return jsonb_build_object('allowed', true, 'consumed_credit', true, 'used', used, 'allowance', free, 'credits', got);
  end if;
  return jsonb_build_object('allowed', false, 'consumed_credit', false, 'used', used, 'allowance', free);
end $$;

create or replace function public.voice_refund_credit(_company uuid, _command text) returns void
language sql security definer set search_path = public as
$$ update public.voice_credits set credits = credits + 1 where company_id = _company and command = _command $$;

revoke all on function public.voice_allowance(text) from public, anon, authenticated;
revoke all on function public.voice_authorize(uuid, text) from public, anon, authenticated;
revoke all on function public.voice_refund_credit(uuid, text) from public, anon, authenticated;
grant execute on function public.voice_allowance(text), public.voice_authorize(uuid, text), public.voice_refund_credit(uuid, text) to service_role;
