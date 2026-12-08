-- Socle LENK OS, migration 20261114191646 (employee_hr_file), copiée depuis l'historique de la base BTP.
alter table public.employees
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists birth_date date,
  add column if not exists birth_place text,
  add column if not exists nationality text,
  add column if not exists social_security_number text,
  add column if not exists address text,
  add column if not exists postal_code text,
  add column if not exists city text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists job_title text,
  add column if not exists qualification text,
  add column if not exists contract_type text,
  add column if not exists hire_date date,
  add column if not exists contract_end_date date,
  add column if not exists trial_end_date date,
  add column if not exists weekly_hours numeric,
  add column if not exists next_medical_visit date,
  add column if not exists certifications text,
  add column if not exists emergency_contact_name text,
  add column if not exists emergency_contact_phone text,
  add column if not exists employment_status text not null default 'actif',
  add column if not exists departure_date date,
  add column if not exists departure_reason text;
alter table public.employees
  add constraint employees_contract_type_check check (contract_type is null or contract_type in ('CDI','CDD','Intérim','Apprentissage','Professionnalisation','Autre')),
  add constraint employees_employment_status_check check (employment_status in ('actif','parti')),
  add constraint employees_weekly_hours_check check (weekly_hours is null or (weekly_hours >= 0 and weekly_hours <= 60)),
  add constraint employees_departure_after_hire check (departure_date is null or hire_date is null or departure_date >= hire_date),
  add constraint employees_cdd_end_after_hire check (contract_end_date is null or hire_date is null or contract_end_date >= hire_date);
comment on column public.employees.social_security_number is 'Donnée sensible (paie, DPAE) : visible du dirigeant uniquement, jamais renvoyée aux salariés.';
;
