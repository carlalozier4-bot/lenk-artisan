-- Socle LENK OS, migration 20261115173143 (0058_signature_documents_salarie), copiée depuis l'historique de la base BTP.

alter table public.employee_safety_items
  add column if not exists signed_via text not null default '',
  add column if not exists signed_at timestamptz;
alter table public.employee_safety_items drop constraint if exists employee_safety_items_signed_via_check;
alter table public.employee_safety_items add constraint employee_safety_items_signed_via_check check (signed_via in ('','papier','espace'));

create or replace function public.guard_safety_signature() returns trigger language plpgsql set search_path to 'public' as $$
declare content_changed boolean; svc boolean := coalesce(auth.role(),'')='service_role' or current_user in ('postgres','service_role','supabase_admin');
begin
  if tg_op='INSERT' then
    if new.signed_via='espace' and not svc then raise exception 'Signature du salarié non modifiable'; end if;
    return new;
  end if;
  content_changed := new.habilitation_title is distinct from old.habilitation_title or new.habilitation_expires_on is distinct from old.habilitation_expires_on
    or new.epi_name is distinct from old.epi_name or new.ce_standard is distinct from old.ce_standard or new.epi_assigned_on is distinct from old.epi_assigned_on
    or new.epi_last_check_on is distinct from old.epi_last_check_on or new.epi_next_check_on is distinct from old.epi_next_check_on;
  if old.signed_via='espace' then
    if content_changed then
      new.signed_on:=null; new.signed_via:=''; new.signed_at:=null;
    elsif not svc and (new.signed_on is distinct from old.signed_on or new.signed_via is distinct from old.signed_via or new.signed_at is distinct from old.signed_at) then
      raise exception 'Signature du salarié non modifiable';
    end if;
  elsif new.signed_via='espace' and not svc then
    raise exception 'Signature du salarié non modifiable';
  end if;
  return new;
end $$;
drop trigger if exists employee_safety_items_signature on public.employee_safety_items;
create trigger employee_safety_items_signature before insert or update on public.employee_safety_items for each row execute function public.guard_safety_signature();

create table if not exists public.employee_documents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  employee_id uuid not null references public.employees(id) on delete cascade,
  kind text not null default 'autre' check (kind in ('diplome','avis_aptitude','habilitation','contrat','identite','autre')),
  title text not null check (length(btrim(title)) between 1 and 200),
  file_name text not null default '',
  storage_path text not null,
  mime text not null default '',
  size_bytes integer not null default 0,
  valid_until date,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists employee_documents_emp on public.employee_documents(company_id, employee_id);
alter table public.employee_documents enable row level security;
revoke all on public.employee_documents from anon, authenticated;
grant select, insert, update, delete on public.employee_documents to service_role;
insert into storage.buckets(id,name,public,file_size_limit) values('employee-documents','employee-documents',false,4200000) on conflict (id) do nothing;

;
