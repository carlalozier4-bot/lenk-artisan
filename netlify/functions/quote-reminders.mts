// Tâche planifiée Netlify : chaque matin, relances des devis (30 j), alertes salariés, alertes immobilières, puis factures impayées + e-mail récapitulatif des alertes.
// Nécessite la variable CRON_SECRET (identique côté application).
export default async () => {
  const base = process.env["URL"], secret = process.env["CRON_SECRET"];
  if (!base || !secret) return new Response("CRON_SECRET ou URL manquant", { status: 500 });
  const call = (path: string) => fetch(`${base}${path}`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } }).then(async r => `${path}: ${r.status} ${await r.text()}`);
  const quotes = await call("/api/cron-quote-reminders");
  const safety = await call("/api/cron-safety-alerts"); // alertes visites médicales / documents des salariés
  const immo = await call("/api/cron-immo-alerts"); // mandats, acquéreurs, diagnostics, actes, attestations ; loyers du mois créés, impayés, révisions, dépôts, fins de bail
  const ownerBilling = await call("/api/cron-owner-profiles-billing"); // le 1er du mois : facture des profils propriétaires actifs de chaque agence
  const billingWatch = await call("/api/cron-owner-billing-watch"); // factures échues des agences : alerte administrateur, suspension à 30 jours, levée au paiement
  const invoices = await call("/api/cron-invoice-reminders"); // en dernier : envoie aussi le récapitulatif d'alertes
  return new Response(`${quotes}\n${safety}\n${immo}\n${ownerBilling}\n${billingWatch}\n${invoices}`);
};
export const config = { schedule: "0 7 * * *" };
