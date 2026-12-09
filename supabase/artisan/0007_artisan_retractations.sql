-- Rétractation en ligne (obligatoire depuis le 19 juin 2026 pour les ventes conclues en ligne) :
-- la cliente se rétracte depuis un formulaire public, reçoit un accusé de réception, l'artisane la traite ici.
create table public.art_withdrawals (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  ref text not null default '',                          -- RET-AAAA-NNN
  first_name text not null default '',
  last_name text not null default '',
  email text not null,
  order_ref text not null default '',                    -- n° de commande ou de facture donné par la cliente
  items text not null default '',                        -- produits concernés
  ordered_on date,
  received_on date,
  address text not null default '',
  message text not null default '',
  order_id uuid references public.art_orders(id) on delete set null,
  status text not null default 'Reçue' check (status in ('Reçue','Produit retourné','Remboursée','Refusée (hors délai ou sur mesure)')),
  ack_sent_at timestamptz,
  refunded_on date,
  note text not null default ''
);
create index art_withdrawals_company_idx on public.art_withdrawals (company_id, created_at desc);
create trigger art_withdrawals_company before insert or update on public.art_withdrawals for each row execute function public.art_same_company();
alter table public.art_withdrawals enable row level security;
revoke all on public.art_withdrawals from anon;
grant select, insert, update, delete on public.art_withdrawals to authenticated;
grant all on public.art_withdrawals to service_role;
create policy art_withdrawals_tenant on public.art_withdrawals for all to authenticated
  using (public.can_access_company(company_id, 'immo')) with check (public.can_access_company(company_id, 'immo'));

-- Dépôt public : fonctionne même boutique fermée (une cliente doit toujours pouvoir se rétracter).
create or replace function public.art_public_withdraw(p_slug text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_company uuid; v_email text; v_id uuid; v_ref text; v_n integer; v_order uuid; c text := '[[:cntrl:]]';
begin
  select company_id into v_company from public.art_settings where public_slug = lower(p_slug);
  if v_company is null then return jsonb_build_object('ok', false, 'raison', 'boutique'); end if;
  if coalesce(p ->> 'site_web', '') <> '' then return jsonb_build_object('ok', true); end if;
  v_email := lower(left(trim(coalesce(p ->> 'email', '')), 120));
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'raison', 'email'); end if;
  if trim(coalesce(p ->> 'produits', '')) = '' and trim(coalesce(p ->> 'commande', '')) = '' then
    return jsonb_build_object('ok', false, 'raison', 'produits');
  end if;
  if (select count(*) from public.art_withdrawals where company_id = v_company and email = v_email and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('ok', false, 'raison', 'trop');
  end if;
  select id into v_order from public.art_orders where company_id = v_company
    and (ref = upper(trim(coalesce(p ->> 'commande', ''))) or invoice_number = upper(trim(coalesce(p ->> 'commande', '')))) limit 1;
  perform pg_advisory_xact_lock(hashtext('art_ret' || v_company::text));
  select coalesce(max(nullif(split_part(ref, '-', 3), '')::int), 0) + 1 into v_n from public.art_withdrawals
    where company_id = v_company and ref like 'RET-' || to_char(now(), 'YYYY') || '-%';
  v_ref := 'RET-' || to_char(now(), 'YYYY') || '-' || lpad(v_n::text, 3, '0');
  insert into public.art_withdrawals (company_id, ref, first_name, last_name, email, order_ref, items, ordered_on, received_on, address, message, order_id)
  values (v_company, v_ref,
    left(regexp_replace(trim(coalesce(p ->> 'prenom', '')), c, '', 'g'), 60), left(regexp_replace(trim(coalesce(p ->> 'nom', '')), c, '', 'g'), 60), v_email,
    left(regexp_replace(trim(coalesce(p ->> 'commande', '')), c, '', 'g'), 40), left(trim(coalesce(p ->> 'produits', '')), 500),
    case when coalesce(p ->> 'commande_le', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'commande_le')::date end,
    case when coalesce(p ->> 'recu_le', '') ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'recu_le')::date end,
    left(trim(coalesce(p ->> 'adresse', '')), 300), left(trim(coalesce(p ->> 'message', '')), 1000), v_order)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'type', 'retractation', 'id', v_id, 'ref', v_ref, 'recu_le', to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY à HH24:MI'));
end $$;
revoke all on function public.art_public_withdraw(text, jsonb) from public;
grant execute on function public.art_public_withdraw(text, jsonb) to anon, authenticated, service_role;
