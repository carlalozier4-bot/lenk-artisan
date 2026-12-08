-- Appliquée via Supabase (apply_migration 0098_voice_credit_orders).
-- Achat de crédits vocaux par le dirigeant : un panier (bénéficiaire × commande × pack), un seul paiement Stripe.
--  * voice_user_credits : crédits personnels d'un salarié / sous-traitant (consommés avant la réserve de l'entreprise).
--  * voice_orders : panier enregistré côté serveur (le prix et les crédits ne viennent jamais du navigateur), crédité une seule fois par le webhook.
--  * voice_authorize(_company,_command,_user) : gratuité du mois, puis crédits personnels, puis réserve de l'entreprise.
create table if not exists public.voice_user_credits (
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null,
  command text not null check (command in ('client','report','quote')),
  credits integer not null default 0 check (credits >= 0),
  primary key (company_id, user_id, command)
);
alter table public.voice_user_credits enable row level security;
revoke all on public.voice_user_credits from anon, authenticated;
grant all on public.voice_user_credits to service_role;

create table if not exists public.voice_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  created_by uuid not null,
  items jsonb not null,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending','paid')),
  stripe_session_id text unique,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.voice_orders enable row level security;
revoke all on public.voice_orders from anon, authenticated;
grant all on public.voice_orders to service_role;

drop function if exists public.voice_authorize(uuid, text);
create or replace function public.voice_authorize(_company uuid, _command text, _user uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare used int; free int; got int; unl boolean;
begin
  select ai_unlimited into unl from public.companies where id = _company for update;
  if not found then return null; end if;
  free := public.voice_allowance(_command);
  select count(*) into used from public.ai_usage where company_id = _company and kind = 'voice_' || _command and created_at >= date_trunc('month', now());
  if coalesce(unl, false) or used < free then
    return jsonb_build_object('allowed', true, 'consumed_credit', false, 'source', 'free', 'used', used, 'allowance', free);
  end if;
  if _user is not null then
    update public.voice_user_credits set credits = credits - 1 where company_id = _company and user_id = _user and command = _command and credits > 0 returning credits into got;
    if found then return jsonb_build_object('allowed', true, 'consumed_credit', true, 'source', 'personal', 'used', used, 'allowance', free, 'credits', got); end if;
  end if;
  update public.voice_credits set credits = credits - 1 where company_id = _company and command = _command and credits > 0 returning credits into got;
  if found then return jsonb_build_object('allowed', true, 'consumed_credit', true, 'source', 'company', 'used', used, 'allowance', free, 'credits', got); end if;
  return jsonb_build_object('allowed', false, 'consumed_credit', false, 'used', used, 'allowance', free);
end $$;

drop function if exists public.voice_refund_credit(uuid, text);
create or replace function public.voice_refund_credit(_company uuid, _command text, _user uuid default null, _source text default 'company') returns void
language plpgsql security definer set search_path = public as $$
begin
  if _source = 'personal' and _user is not null then
    update public.voice_user_credits set credits = credits + 1 where company_id = _company and user_id = _user and command = _command;
  else
    update public.voice_credits set credits = credits + 1 where company_id = _company and command = _command;
  end if;
end $$;

-- Crédite une commande payée : une seule fois, et seulement si le montant réglé correspond au panier.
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
      insert into public.voice_user_credits (company_id, user_id, command, credits) values (_company, (it->>'userId')::uuid, it->>'command', (it->>'credits')::int)
        on conflict (company_id, user_id, command) do update set credits = public.voice_user_credits.credits + excluded.credits;
    end if;
  end loop;
  update public.voice_orders set status = 'paid', stripe_session_id = _session, paid_at = now() where id = _order;
  return 'ok';
end $$;

revoke all on function public.voice_authorize(uuid, text, uuid), public.voice_refund_credit(uuid, text, uuid, text), public.voice_apply_order(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.voice_authorize(uuid, text, uuid), public.voice_refund_credit(uuid, text, uuid, text), public.voice_apply_order(uuid, uuid, text, integer) to service_role;
