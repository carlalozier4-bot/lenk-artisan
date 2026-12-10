-- 1. Logo de l'entreprise (colonne absente du socle de cette base).
alter table public.companies add column if not exists logo_data text;

-- 2. Retenue calculée selon l'état du produit au retour (modifiable ensuite à la main).
--    Part de la bougie et des fondants dans le prix = leur part dans le coût des matières de la recette
--    (à défaut : bougie 60 %, fondants 30 %, carte et emballage 10 %). Frais d'envoi jamais retenus.
alter table public.art_withdrawals drop constraint if exists art_withdrawals_return_state_check;
alter table public.art_withdrawals add constraint art_withdrawals_return_state_check check (return_state in
  ('','Coffret fermé (sticker intact)','Ouvert, bougie jamais allumée','Bougie allumée','Fondant entamé','Bougie allumée et fondants entamés','Non retourné'));

create or replace function public.art_withdrawal_deduction() returns trigger language plpgsql set search_path = public as $$
declare v_base numeric; v_total numeric; v_product uuid; cb numeric; cf numeric; ct numeric; sb numeric := 0.6; sf numeric := 0.3;
begin
  if new.order_id is null or new.return_state = '' then return new; end if;
  if tg_op = 'UPDATE' and new.return_state is not distinct from old.return_state and new.order_id is not distinct from old.order_id then
    return new;  -- retenue modifiée à la main : on la garde
  end if;
  select greatest(coalesce(unit_price, 0) * quantity - discount, 0), total_ttc, product_id into v_base, v_total, v_product
    from public.art_orders where id = new.order_id and company_id = new.company_id;
  if v_base is null then return new; end if;
  select sum(case when r.part ilike 'bougie%' then r.quantity * coalesce(ms.unit_cost, 0) else 0 end),
         sum(case when r.part ilike 'fondant%' then r.quantity * coalesce(ms.unit_cost, 0) else 0 end),
         sum(r.quantity * coalesce(ms.unit_cost, 0))
    into cb, cf, ct
    from public.art_recipe_lines r left join public.art_material_stock ms on ms.id = r.material_id
    where r.product_id = v_product;
  if coalesce(ct, 0) > 0 then sb := cb / ct; sf := cf / ct; end if;
  new.deduction := round(case new.return_state
    when 'Bougie allumée' then v_base * sb
    when 'Fondant entamé' then v_base * sf
    when 'Bougie allumée et fondants entamés' then v_base * (sb + sf)
    when 'Non retourné' then v_total
    else 0 end, 2);
  return new;
end $$;
revoke execute on function public.art_withdrawal_deduction() from public, anon, authenticated;
drop trigger if exists art_withdrawals_deduction on public.art_withdrawals;
create trigger art_withdrawals_deduction before insert or update on public.art_withdrawals for each row execute function public.art_withdrawal_deduction();

notify pgrst, 'reload schema';
