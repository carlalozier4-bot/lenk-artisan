-- Socle LENK OS, migration 20261117181207 (voice_credits_welcome_offer), copiée depuis l'historique de la base BTP.
-- 1 commande offerte par mois pour chaque commande vocale.
create or replace function public.voice_allowance(_command text) returns integer language sql immutable as
$$ select case when _command in ('client','report','quote') then 1 else 0 end $$;

-- Offre de bienvenue à l'inscription : 4 clients, 2 comptes rendus, 2 devis (consommée après la commande offerte du mois).
create or replace function public.voice_welcome_credits() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.voice_credits (company_id, command, credits) values (new.id,'client',4),(new.id,'report',2),(new.id,'quote',2) on conflict do nothing;
  return new;
end $$;
revoke all on function public.voice_welcome_credits() from public, anon, authenticated;
drop trigger if exists voice_welcome_credits on public.companies;
create trigger voice_welcome_credits after insert on public.companies for each row execute function public.voice_welcome_credits();

-- Entreprises déjà inscrites : même offre de bienvenue (sans écraser un solde existant).
insert into public.voice_credits (company_id, command, credits)
select c.id, v.command, v.credits from public.companies c cross join (values ('client',4),('report',2),('quote',2)) as v(command, credits)
on conflict do nothing;
;
