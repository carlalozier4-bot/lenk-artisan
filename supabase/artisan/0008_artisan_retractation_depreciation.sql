-- Rétractation : état du produit au retour et retenue pour perte de valeur (article L221-23 du Code de la consommation).
alter table public.art_withdrawals
  add column if not exists return_state text not null default '' check (return_state in ('','Coffret fermé (sticker intact)','Ouvert, bougie jamais allumée','Bougie allumée','Fondant entamé','Non retourné')),
  add column if not exists deduction numeric(10,2) not null default 0 check (deduction >= 0),
  add column if not exists credit_document_id uuid references public.art_documents(id) on delete set null;

-- Avoir de rétractation remboursé → la rétractation passe « Remboursée » toute seule.
create or replace function public.art_withdrawal_refunded() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'Avoir' and new.status = 'Payée' and (tg_op = 'INSERT' or old.status is distinct from 'Payée') then
    update public.art_withdrawals set status = 'Remboursée', refunded_on = coalesce(new.paid_on, current_date)
      where credit_document_id = new.id and company_id = new.company_id;
  end if;
  return new;
end $$;
revoke execute on function public.art_withdrawal_refunded() from public, anon, authenticated;
drop trigger if exists art_documents_withdrawal on public.art_documents;
create trigger art_documents_withdrawal after insert or update on public.art_documents for each row execute function public.art_withdrawal_refunded();
