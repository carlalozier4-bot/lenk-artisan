# LENK OS — version Artisans & Créateurs

Cinquième version métier de LENK OS, **100 % distincte** des versions BTP (`lenk-os`), Immobilier (`lenk-immo`), Hôtellerie & Gîtes (`lenk-hotel`) et Automobile (`lenk-auto`).
Copie isolée de `lenk-auto` du 08/12/2026 (commit 78898cb), sans historique ni secret, adaptée à la fabrication artisanale et à la vente
(bougies, savons, bijoux, céramique, couture…) d'après le classeur « Petit théâtre de cire - Gestion (LENK OS) » et ses deux scripts Apps Script.

- Dépôt : `carlalozier4-bot/lenk-artisan` (privé)
- Base Supabase : `lenk-artisan` (ref `obxkakpjnsbunpckfelk`, eu-west-1) — aucune base partagée
- Hébergement : site Netlify `lenk-artisan`
- Secret GitHub Actions des migrations : `LENK_ARTISAN_DATABASE_URL` (les workflows refusent toute autre base)
- Migrations métier : `supabase/artisan/` (tables `art_*`), appliquées après le socle et les migrations héritées

## Ce que reprend le module Artisans (classeur → logiciel)

| Classeur / script | Logiciel |
|---|---|
| Accueil, Mon mois, Tableau de bord, Points d'étape | Tableau de bord (`/app`) : objectif net, coffrets à vendre, calendrier, « À faire maintenant » |
| Clients, Commandes, Facture | Clientes, Commandes (n° de facture au paiement, PDF, envoi par e-mail, envoi automatique) |
| Catalogue, Prix de revient, Calculateurs | Catalogue (coût, marge après prélèvements, stock), Recettes, Calculateur de coulée |
| Fabrication, Tests combustion, Étiquettes CLP | Fabrication (lot prêt à vendre → stock déduit tout seul), Tests & qualité (diagnostic de mèche), Étiquettes CLP |
| Matières, Mouvements stock | Matières (stock et coût moyen calculés), Mouvements de stock |
| Réservations site, Demandes de devis, Formulaire | Précommandes & liste d'attente, Demandes de devis, API publique `/api/boutique` |
| Dépenses, Charges fixes, Livre des recettes, URSSAF | Dépenses, Charges fixes, Livre des recettes (automatique), URSSAF (mois par mois) |
| Réseaux sociaux, Abonnés, Publicités, À faire | Réseaux sociaux, Abonnés, Publicités (CTR, coût par commande, retour), À faire |
| Résumé du matin (script) | Tâche planifiée `/api/cron-artisan-summary` (8 h, heure de Paris) |

---

# LENK OS

Application de gestion pour artisans du BTP : devis par la voix, factures et situations de travaux, relances d'impayés, suivi de trésorerie, et un régime fiscal (franchise de TVA ou TVA) qui évolue avec l'entreprise.

Le code est privé. Le tableur Google Sheets d'origine sert de cahier des charges, il n'est pas le produit.

## Architecture

- **Base de données et comptes** : Supabase (projet `lenk-os`, région `eu-west-3`). Une base unique, une entreprise égale un espace isolé par RLS.
- **Hébergement** : Netlify.
- **Paiements et abonnements** : Stripe.
- **Automatisations** : Make, puis fonctions côté serveur pour tout ce qui est sensible (IA, mises en demeure, envois).
- **Facture électronique** : via une plateforme agréée par API (Abby envisagée, conditions d'accès à confirmer auprès d'elle).

## Règles de conception

1. **Un chiffre, une source.** Le chiffre d'affaires, les marges et les totaux se calculent depuis les factures, jamais saisis à la main.
2. **Le régime fiscal est daté** (`regimes_fiscaux`). Chaque devis et chaque facture garde le régime en vigueur à son émission.
3. **Les règles fiscales sont versionnées** (`regles_fiscales`) avec leur source : seuils de franchise de TVA, plafond micro, mis à jour pour tous les clients.
4. **Aucun texte de conformité écrit en dur.** Les messages « conforme », « à jour » viennent des données réelles.
5. **Aucun secret dans le code.** Les clés sont dans les variables d'environnement (voir `.env.example`).
6. **Relances et mises en demeure : validation humaine.** Une lettre n'est « envoyée » qu'après confirmation du prestataire d'envoi. L'indemnité de 40 € ne s'applique qu'aux clients professionnels, à confirmer.

## Base de données

Le schéma de référence est celui du code importé de Lovable : 24 migrations dans `drizzle/migrations/` (0000 à 0023), appliquées telles quelles sur le projet Supabase `lenk-os`. Il couvre 35 tables (entreprises, clients, chantiers, devis, factures, encaissements, banque, stock, pointages, portail client, signature…), toutes protégées par RLS, avec factures émises et devis signés immuables.

Mon premier schéma, plus petit, est conservé pour mémoire dans `docs/schema-initial-abandonne/`. Ses idées utiles (régime de TVA daté, règles fiscales versionnées avec leur source, alertes de seuil) seront ajoutées par-dessus, dans de nouvelles migrations (0024 et suivantes).

Le bucket de stockage privé `company-documents` est requis par les règles de sécurité.

## Seuils de référence 2026

| Règle | Valeur | Source |
|---|---|---|
| Franchise de TVA, services, seuil de base | 37 500 € | LégiFiscal, Abby |
| Franchise de TVA, services, seuil majoré | 41 250 € | LégiFiscal, Abby |
| Plafond micro-entreprise, services (2026-2028) | 83 600 € | LégiFiscal |

## À faire

- [ ] Connexion et création d'entreprise
- [ ] Clients, chantiers, catalogue d'ouvrages (import depuis le Sheet)
- [ ] Devis, avec dictée vocale
- [ ] Factures et situations de travaux
- [ ] Alertes de seuil de TVA et de plafond micro
- [ ] Relances d'impayés avec validation
- [ ] Abonnements Stripe
- [ ] Facture électronique
