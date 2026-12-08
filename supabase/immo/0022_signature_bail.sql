-- Signature du bail par le locataire : code à 6 chiffres envoyé par e-mail + signature à l'écran.
alter table public.immo_leases
  add column if not exists tenant_signature_png text,
  add column if not exists signed_on timestamptz,
  add column if not exists signed_method text,
  add column if not exists signed_to text;
create table if not exists public.immo_lease_codes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  lease_id uuid not null references public.immo_leases(id) on delete cascade,
  code_hash text not null,
  sent_to text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists immo_lease_codes_idx on public.immo_lease_codes(lease_id, created_at desc);
alter table public.immo_lease_codes enable row level security;
revoke all on public.immo_lease_codes from anon, authenticated;
grant all on public.immo_lease_codes to service_role;
