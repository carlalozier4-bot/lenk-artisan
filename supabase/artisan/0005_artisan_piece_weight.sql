-- Poids visé d'une pièce (fondant fini = cire + parfum), comme le « Calculateur fondants » du classeur (25 g par défaut).
alter table public.art_pieces add column if not exists weight_g numeric(8,1) check (weight_g is null or weight_g > 0);
update public.art_pieces set weight_g = 25 where kind = 'Fondant' and weight_g is null;
