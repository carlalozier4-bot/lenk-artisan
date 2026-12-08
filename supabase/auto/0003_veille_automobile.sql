-- Veille de l'actualité automobile : thèmes propres au négoce de véhicules d'occasion.
-- Les actualités immobilières héritées de la copie ne concernent pas ce métier : elles sont retirées.
delete from public.trade_news where category not in (
  'Réglementation VO & livre de police', 'Fiscal & social', 'Carte grise & SIV', 'Marché VO & cotes', 'Contrôle technique & normes', 'Électrique & aides', 'Facturation électronique'
);
alter table public.trade_news drop constraint if exists trade_news_category_check;
alter table public.trade_news add constraint trade_news_category_check check (category = any (array[
  'Réglementation VO & livre de police', 'Fiscal & social', 'Carte grise & SIV', 'Marché VO & cotes', 'Contrôle technique & normes', 'Électrique & aides', 'Facturation électronique'
]::text[]));
