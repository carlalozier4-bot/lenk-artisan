-- Veille de l'actualité immobilière : thèmes propres à l'agence immobilière.
alter table public.trade_news drop constraint if exists trade_news_category_check;
alter table public.trade_news add constraint trade_news_category_check check (category = any (array[
  'Réglementation & loi Hoguet', 'Fiscal & social', 'Crédit & financement', 'Marché & prix', 'Location & copropriété', 'Énergie & diagnostics', 'Facturation électronique'
]::text[]));
