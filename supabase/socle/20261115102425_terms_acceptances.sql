-- Socle LENK OS, migration 20261115102425 (terms_acceptances), copiée depuis l'historique de la base BTP.
create table public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (length(version) between 1 and 60),
  accepted_at timestamptz not null default now(),
  ip text,
  user_agent text,
  source text not null default 'inscription' check (source in ('inscription','connexion')),
  unique (user_id, version)
);
alter table public.terms_acceptances enable row level security;
revoke all on public.terms_acceptances from anon, authenticated;
create or replace function public.terms_acceptances_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'Une acceptation des CGU ne peut être ni modifiée ni supprimée.';
end $$;
create trigger terms_acceptances_no_update before update on public.terms_acceptances for each row execute function public.terms_acceptances_immutable();

;
