-- LENK OS Hôtellerie : paiements des séjours (acompte, solde, impayés) et page « Mon séjour » du voyageur.

-- Règles de paiement de l'établissement.
create table public.hotel_payment_settings (
  company_id uuid primary key references public.companies(id) on delete cascade,
  deposit_percent integer not null default 30 check (deposit_percent between 0 and 100),
  deposit_due_days integer not null default 3 check (deposit_due_days between 0 and 30),
  balance_days_before integer not null default 14 check (balance_days_before between 0 and 90),
  grace_days integer not null default 2 check (grace_days between 0 and 30),
  auto_reminders boolean not null default true,
  auto_cancel boolean not null default false,
  payment_instructions text not null default '' check (length(payment_instructions) <= 2000),
  payment_link text not null default '' check (payment_link = '' or payment_link ~ '^https://[^\s]+$'),
  updated_at timestamptz not null default now()
);

-- Canal qui encaisse lui-même le voyageur (Airbnb, Abritel…) : pas d'impayé à suivre côté établissement.
alter table public.hotel_channels add column collects_payment boolean not null default false;
update public.hotel_channels set collects_payment = true where name in ('Airbnb','Abritel / VRBO','Expedia');

-- Informations d'arrivée, visibles par le voyageur uniquement une fois le séjour payé.
alter table public.hotel_units add column address text not null default '' check (length(address) <= 300);
alter table public.hotel_units add column arrival_instructions text not null default '' check (length(arrival_instructions) <= 3000);

-- Lien secret de la page « Mon séjour » et suivi des relances.
alter table public.hotel_bookings add column guest_token text not null default encode(gen_random_bytes(24), 'hex');
create unique index hotel_bookings_guest_token_idx on public.hotel_bookings (guest_token);
alter table public.hotel_bookings add column reminder_count integer not null default 0;
alter table public.hotel_bookings add column last_reminder_on date;

-- Journal des paiements reçus (virement, chèque, espèces, carte, ANCV…).
create table public.hotel_payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  booking_id uuid not null references public.hotel_bookings(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  paid_on date not null default current_date,
  method text not null default 'Virement' check (method in ('Virement','Carte','Chèque','Espèces','Chèques-vacances (ANCV)','Lien de paiement','Autre')),
  note text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now()
);
create index hotel_payments_booking_idx on public.hotel_payments (booking_id);
create index hotel_payments_company_idx on public.hotel_payments (company_id);

create or replace function public.hotel_payment_same_company() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.hotel_bookings where id = new.booking_id and company_id = new.company_id) then
    raise exception 'Réservation inconnue pour cet établissement.'; end if;
  return new;
end $$;
create trigger hotel_payments_company before insert or update on public.hotel_payments for each row execute function public.hotel_payment_same_company();

do $$ declare t text; begin
  foreach t in array array['hotel_payment_settings','hotel_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_access_company(company_id, ''immo'')) with check (public.can_access_company(company_id, ''immo''))', t || '_tenant', t);
  end loop;
end $$;
