-- Socle LENK OS, migration 20261117172429 (company_trades_profile), copiée depuis l'historique de la base BTP.
alter table public.company_trades
  add column if not exists trade_key text not null default '',
  add column if not exists description text not null default '',
  add column if not exists pricing_unit text not null default 'heure' check (pricing_unit in ('heure','jour','m2','ml','m3','unite','forfait')),
  add column if not exists sell_rate_ht numeric not null default 0 check (sell_rate_ht >= 0),
  add column if not exists cost_rate_ht numeric not null default 0 check (cost_rate_ht >= 0),
  add column if not exists overhead_pct numeric not null default 0 check (overhead_pct >= 0 and overhead_pct <= 200),
  add column if not exists target_margin_pct numeric not null default 0 check (target_margin_pct >= 0 and target_margin_pct < 100),
  add column if not exists budget_materials_ht numeric not null default 0 check (budget_materials_ht >= 0),
  add column if not exists budget_labour_ht numeric not null default 0 check (budget_labour_ht >= 0),
  add column if not exists budget_subcontract_ht numeric not null default 0 check (budget_subcontract_ht >= 0),
  add column if not exists budget_hours numeric not null default 0 check (budget_hours >= 0),
  add column if not exists revenue_target_ht numeric not null default 0 check (revenue_target_ht >= 0),
  add column if not exists vat_rate numeric check (vat_rate is null or vat_rate in (0,5.5,10,20)),
  add column if not exists reverse_charge boolean not null default false,
  add column if not exists subcontract_share_pct numeric not null default 0 check (subcontract_share_pct >= 0 and subcontract_share_pct <= 100),
  add column if not exists supplies_share_pct numeric not null default 0 check (supplies_share_pct >= 0 and supplies_share_pct <= 100),
  add column if not exists micro_category text not null default '' check (micro_category in ('','services','vente')),
  add column if not exists decennale_covered text not null default 'a_verifier' check (decennale_covered in ('oui','non','a_verifier','na')),
  add column if not exists qualification text not null default '',
  add column if not exists revenue_account text not null default '' check (revenue_account = '' or revenue_account ~ '^7[0-9]{2,7}$'),
  add column if not exists lead_employee_id uuid;
;
