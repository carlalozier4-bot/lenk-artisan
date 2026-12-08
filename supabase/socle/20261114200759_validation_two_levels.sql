-- Socle LENK OS, migration 20261114200759 (validation_two_levels), copiée depuis l'historique de la base BTP.
alter table public.employees add column if not exists manager_employee_id uuid references public.employees(id) on delete set null;
alter table public.employees add constraint employees_not_own_manager check (manager_employee_id is null or manager_employee_id <> id);

alter table public.client_proposals drop constraint client_proposals_status_check;
alter table public.quote_proposals drop constraint quote_proposals_status_check;
update public.client_proposals set status='pending_final' where status='pending';
update public.quote_proposals set status='pending_final' where status='pending';
alter table public.client_proposals alter column status set default 'pending_final';
alter table public.quote_proposals alter column status set default 'pending_final';
alter table public.client_proposals add constraint client_proposals_status_check check (status in ('pending_manager','pending_final','approved','rejected'));
alter table public.quote_proposals add constraint quote_proposals_status_check check (status in ('pending_manager','pending_final','approved','rejected'));

alter table public.client_proposals add column reviewer_user_id uuid, add column first_by uuid, add column first_by_name text not null default '', add column first_at timestamptz, add column first_note text not null default '' check (length(first_note) <= 300);
alter table public.quote_proposals add column reviewer_user_id uuid, add column first_by uuid, add column first_by_name text not null default '', add column first_at timestamptz, add column first_note text not null default '' check (length(first_note) <= 300);
create index client_proposals_reviewer on public.client_proposals(reviewer_user_id) where status='pending_manager';
create index quote_proposals_reviewer on public.quote_proposals(reviewer_user_id) where status='pending_manager';
;
