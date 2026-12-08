-- Confirmation des rendez-vous par e-mail : e-mail du client, lien de confirmation, suivi des envois.
alter table public.immo_appointments
  add column if not exists client_email text not null default '',
  add column if not exists confirm_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  add column if not exists confirmation_sent_at timestamptz,
  add column if not exists reminder_sent_at timestamptz,
  add column if not exists confirmed_at timestamptz;
create unique index if not exists immo_appointments_confirm_token_key on public.immo_appointments(confirm_token);
