import type { BusinessRow, Company } from "@/types/btp";
import { vatConsistency } from "./einvoice";

export type CheckState = "passed" | "failed" | "pending";
export type InvoiceCheck = { id: string; label: string; state: CheckState; detail: string };
export type FacturxReport = { number: string; checkedAt: string; checks: InvoiceCheck[]; errors: number; pending: number };
const text = (value: unknown) => typeof value === "string" && value.trim().length > 0;
const numeric = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const date = (value: unknown) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

export function checkFacturx(company: Company, invoice: BusinessRow, client: BusinessRow | undefined, invoices: BusinessRow[] = [invoice], checkedAt = new Date().toISOString()): FacturxReport {
  if (invoice.company_id !== company.id) throw new Error("Facture d’une autre entreprise : contrôle refusé");
  const checks: InvoiceCheck[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string) => checks.push({ id, label, state: ok ? "passed" : "failed", detail });
  const pending = (id: string, label: string, detail: string) => checks.push({ id, label, state: "pending", detail });
  add("seller", "Identité de l’émetteur", text(company.name) && text(company.address) && /^\d{14}$/.test((company.siret ?? "").replace(/\s/g, "")), "Nom, adresse et format SIRET à 14 chiffres. L’existence légale n’est pas vérifiée.");
  const linked = client?.company_id === company.id && client.id === invoice["client_id"];
  add("buyer", "Destinataire de la facture", Boolean(linked && text(client?.name) && text(client?.["address"])), "Client rattaché à cette entreprise, nom et adresse renseignés.");
  add("number", "Numéro unique", text(invoice["number"]) && invoices.filter(r => r.company_id === company.id && String(r["number"] ?? "").trim() === String(invoice["number"] ?? "").trim()).length === 1, "Unicité dans les factures chargées de votre entreprise ; continuité de numérotation non vérifiée.");
  const issueDate = invoice["issue_date"];
  if (issueDate === undefined) pending("issue-date", "Date d’émission", "Date d’émission dédiée absente : la date de création ne constitue pas une preuve.");
  else add("issue-date", "Date d’émission", date(issueDate), "Une date calendaire au format AAAA-MM-JJ est nécessaire.");
  add("due-date", "Échéance", date(invoice["due_date"]) && (!date(issueDate) || String(invoice["due_date"]) >= String(issueDate)), "Date valide, postérieure ou égale à l’émission lorsque celle-ci est disponible.");
  add("tax-mention", "Mention fiscale", text(invoice["tax_mention"]), "Mention TVA, franchise ou autoliquidation renseignée ; applicabilité juridique à confirmer.");
  const ht = invoice.total_ht ?? invoice.amount_ht;
  add("ht", "Montant HT", numeric(ht) && ht >= 0, "Montant numérique, fini et non négatif (contrôle de facture, hors avoir).");
  const rate = invoice["tva_rate"];
  add("vat-rate", "Taux de TVA", numeric(rate) && rate >= 0 && rate <= 100, "Taux enregistré en pourcentage, entre 0 et 100 ; taux applicable aux travaux à confirmer.");
  const vat = invoice["vat_amount"], ttc = invoice["total_ttc"];
  if (numeric(ht) && numeric(vat) && numeric(ttc)) add("totals", "Réconciliation HT + TVA = TTC", Math.abs(Math.round(ht * 100) + Math.round(vat * 100) - Math.round(ttc * 100)) <= 2, "Tolérance d’arrondi de 0,02 €. TVA contrôlée avant déduction de la retenue de garantie.");
  else pending("totals", "Réconciliation HT + TVA = TTC", "Totaux TVA et TTC dédiés manquants : aucune cohérence comptable n’est présumée.");
  const vatProblem = vatConsistency({ tva_regime: (company as Record<string, unknown>)["tva_regime"] as string | null | undefined }, { vat_amount: numeric(vat) ? vat : 0, total_ht: numeric(ht) ? ht : 0 });
  add("vat-regime", "Cohérence du régime de TVA", !vatProblem, vatProblem ?? "Le montant de TVA est cohérent avec le régime de TVA de l'entreprise (franchise ou assujettie).");
  const lines = invoice["lines"];
  add("lines", "Lignes de facturation", Array.isArray(lines) && lines.length > 0, "Au moins une ligne détaillée requise ; rapprochement des quantités, prix et situations à valider dans le XML.");
  pending("xml", "XML CII · EN 16931", "Non bloquant pour l'envoi par la plateforme agréée : B2Brouter produit le fichier structuré (EN 16931) à partir des données de la facture. Le fichier officiel est celui de la plateforme ; le XML fabriqué par LENK OS (copie de test par e-mail) n'est pas contrôlé ici. Produire le XML CII au profil choisi puis fournir le résultat de validation XSD et Schematron (règles métier et totaux).");
  pending("pdfa", "PDF/A-3", "Non bloquant pour l'envoi par la plateforme agréée. Ne concerne que le PDF Factur-X fabriqué par LENK OS. Produire le fichier final et fournir un rapport de validation PDF/A-3, par exemple via veraPDF.");
  pending("embedding", "Pièce jointe et métadonnées Factur-X", "Non bloquant pour l'envoi par la plateforme agréée. Ne concerne que le PDF Factur-X fabriqué par LENK OS. Vérifier factur-x.xml embarqué, type MIME, relation AF, profil/version dans les métadonnées XMP et concordance PDF/XML sur le fichier final.");
  pending("delivery", "Transmission et réception", "Joindre la preuve de dépôt et les statuts de réception de la plateforme agréée ; un statut saisi ne vaut pas preuve.");
  return { number: String(invoice["number"] || invoice.name), checkedAt, checks, errors: checks.filter(c => c.state === "failed").length, pending: checks.filter(c => c.state === "pending").length };
}

export function facturxReportText(report: FacturxReport) {
  return ["LENK OS — Rapport de préparation Factur-X", `Facture : ${report.number}`, `Contrôle : ${report.checkedAt}`, "Ce rapport n’est ni une certification ni une validation du fichier Factur-X final.", `Erreurs : ${report.errors} | Non vérifiés : ${report.pending}`, ...report.checks.map(c => `[${c.state === "passed" ? "VÉRIFIÉ" : c.state === "failed" ? "À CORRIGER" : "NON VÉRIFIÉ"}] ${c.label}\n${c.detail}`)].join("\n\n");
}