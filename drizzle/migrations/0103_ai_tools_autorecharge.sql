-- Rachat automatique pour les outils IA (lectures de justificatifs, imports de relevés, analyses, messages assistant).
-- Même principe que voice_autorecharge : seuil choisi par le dirigeant, pack, plafond mensuel, consentement explicite.
-- Les crédits achetés ne sont jamais remis à zéro : ce sont des soldes (companies.*_credits) qui ne baissent qu'à l'usage.
create table if not exists public.ai_autorecharge (
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null check (tool in ('receipts','imports','analyses','chat')),
  enabled boolean not null default false,
  threshold integer not null default 3 check (threshold between 1 and 100),
  pack text not null,
  monthly_cap_cents integer not null default 5000 check (monthly_cap_cents between 500 and 100000),
  consent_at timestamptz,
  consent_by uuid,
  last_error text not null default '',
  updated_at timestamptz not null default now(),
  primary key (company_id, tool)
);
alter table public.ai_autorecharge enable row level security;
revoke all on public.ai_autorecharge from anon, authenticated;
grant all on public.ai_autorecharge to service_role;

create table if not exists public.ai_auto_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  tool text not null check (tool in ('receipts','imports','analyses','chat')),
  pack text not null,
  credits integer not null check (credits > 0),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending','paid','failed','to_check')),
  stripe_payment_intent text,
  created_at timestamptz not null default now()
);
create index if not exists ai_auto_orders_company_month on public.ai_auto_orders (company_id, tool, created_at desc);
alter table public.ai_auto_orders enable row level security;
revoke all on public.ai_auto_orders from anon, authenticated;
grant all on public.ai_auto_orders to service_role;
