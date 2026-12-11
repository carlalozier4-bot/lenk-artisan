# Artisans & Créateurs : encaisser sur le compte Stripe existant de l'artisane (« compte direct »)

Alternative à Stripe Connect quand l'artisane a déjà son propre compte Stripe : pas de second compte,
pas de compte plateforme Connect. Le logiciel crée les paiements Checkout **avec une clé de son compte**,
sans en-tête `Stripe-Account`, et reçoit les paiements par un **webhook classique** de ce compte.

## Variables Netlify (marquées « secrètes », saisies par l'artisane, jamais dans le code ni en base)

| Variable | Valeur |
|---|---|
| `STRIPE_DIRECT_COMPANY_ID` | identifiant LENK de l'entreprise (une seule entreprise par clé) |
| `STRIPE_DIRECT_KEY` | clé restreinte `rk_live_…` du compte de l'artisane |
| `STRIPE_DIRECT_WEBHOOK_SECRET` | secret `whsec_…` de l'endpoint ci-dessous |
| `STRIPE_DIRECT_MODE` | `test` pour essayer avec `STRIPE_DIRECT_TEST_KEY` (`rk_test_…`) et `STRIPE_DIRECT_TEST_WEBHOOK_SECRET` ; vide ou autre = réel |

Clé restreinte, droits minimum : **Checkout Sessions : écriture**. Facultatif : **Comptes (Connect) : lecture**
pour que le logiciel lise `charges_enabled` (sinon il vérifie la clé en lisant les sessions Checkout).

## Webhook (tableau de bord Stripe de l'artisane > Développeurs > Webhooks)

- URL : `https://lenk-artisan.netlify.app/api/stripe-direct-webhook`
- Type : événements de **votre compte** (pas « comptes connectés »)
- Événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`

## Effets

- Paramètres > Paiement par carte : « prêt à encaisser » (mode réel / test affiché), bouton Connect masqué.
- `GET /api/boutique?b=…` → `paiement_en_ligne: true`.
- Précommande : Checkout = coffret + accessoires + **frais d'envoi une seule fois** (réglage « port moyen »).
- Paiement → commande « Payé » (port porté sur la commande du coffret), n° de facture, stock vendu.
- Remboursement : à faire dans Stripe, puis annuler / faire un avoir dans le logiciel (pas automatique).

Les autres entreprises restent sur Connect : rien ne change pour elles.
