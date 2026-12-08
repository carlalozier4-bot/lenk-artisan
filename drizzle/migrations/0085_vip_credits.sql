-- Appliquée via Supabase (apply_migration vip_credits).
-- companies.vip_credits ; grant_vip_credits / vip_consume_credit (service_role uniquement) ;
-- protect_company_identity étendu : les compteurs de crédits (chat, analyse, import, VIP) ne se modifient pas depuis le navigateur.
alter table public.companies add column if not exists vip_credits integer not null default 0 check (vip_credits >= 0);
-- grant_vip_credits(_company,_credits,_pack,_session) : crédit idempotent par session Stripe (ai_credit_grants).
-- vip_consume_credit(_company) : retire 1 crédit si disponible, renvoie true/false.
