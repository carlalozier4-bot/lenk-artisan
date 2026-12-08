-- Socle LENK OS, migration 20261114180842 (platform_admins_ai_overview), copiée depuis l'historique de la base BTP.
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, authenticated;
grant all on public.platform_admins to service_role;
comment on table public.platform_admins is 'Administrateurs de la plateforme (propriétaire du logiciel). Aucun accès depuis le navigateur : lecture serveur uniquement.';

-- LENK Immo : l'administrateur du BTP n'existe pas dans cette base. L'admin Immo sera ajouté après la création de son compte.

create or replace function public.admin_ai_overview()
returns table (company_id uuid, name text, plan text, subscription_status text, quota integer, quota_override integer, credits integer, used bigint, input_tokens bigint, output_tokens bigint)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.plan, c.subscription_status,
    coalesce(c.ai_quota_override, q.monthly_quota, (select monthly_quota from public.ai_plan_quotas where plan = 'essai'), 10)::integer,
    c.ai_quota_override::integer, coalesce(c.ai_credits, 0)::integer,
    coalesce(u.n, 0), coalesce(u.i, 0), coalesce(u.o, 0)
  from public.companies c
  left join public.ai_plan_quotas q on q.plan = c.plan
  left join lateral (
    select count(*) n, coalesce(sum(input_tokens), 0) i, coalesce(sum(output_tokens), 0) o
    from public.ai_usage a
    where a.company_id = c.id
      and a.created_at >= (date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris')
  ) u on true
  order by coalesce(u.n, 0) desc, c.name;
$$;
revoke execute on function public.admin_ai_overview() from public, anon, authenticated;
grant execute on function public.admin_ai_overview() to service_role;
;
