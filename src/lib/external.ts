/** Sous-traitants et extras : fiche complète, validation et contrôle de conformité (pur, sans accès base). */
export type WorkerKind = "sous_traitant" | "extra";
export const KIND_LABEL: Record<WorkerKind, string> = { sous_traitant: "Sous-traitant", extra: "Extra" };

export type FieldType = "text" | "date" | "number" | "select" | "textarea";
export type Field = { key: string; label: string; type: FieldType; kinds?: WorkerKind[]; options?: Array<[string, string]>; required?: boolean; hint?: string; max?: number };
export type Section = { title: string; fields: Field[] };

const LEGAL_FORMS: Array<[string, string]> = [["", "—"], ["Micro-entrepreneur", "Micro-entrepreneur (auto-entrepreneur)"], ["EI", "Entreprise individuelle"], ["EURL", "EURL"], ["SARL", "SARL"], ["SASU", "SASU"], ["SAS", "SAS"], ["SA", "SA"], ["Autre", "Autre"]];
const EMPLOYMENT: Array<[string, string]> = [["", "—"], ["Indépendant", "Indépendant / auto-entrepreneur"], ["Intérimaire", "Intérimaire (agence)"], ["CDD d'usage", "CDD d'usage"], ["Détaché", "Travailleur détaché"], ["Autre", "Autre"]];
const ST: WorkerKind[] = ["sous_traitant"], EX: WorkerKind[] = ["extra"];

export const SECTIONS: Section[] = [
  { title: "Identité", fields: [
    { key: "display_name", label: "Raison sociale ou nom complet", type: "text", required: true, max: 200 },
    { key: "legal_form", label: "Forme juridique", type: "select", options: LEGAL_FORMS, kinds: ST },
    { key: "siret", label: "SIRET", type: "text", max: 20, hint: "Obligatoire pour un sous-traitant ou un indépendant" },
    { key: "vat_number", label: "N° de TVA intracommunautaire", type: "text", max: 30, kinds: ST },
    { key: "naf_code", label: "Code NAF / APE", type: "text", max: 10, kinds: ST },
    { key: "rcs_city", label: "Ville d’immatriculation (RCS / RM)", type: "text", max: 80, kinds: ST },
    { key: "first_name", label: "Prénom", type: "text", max: 100, kinds: EX },
    { key: "last_name", label: "Nom", type: "text", max: 100, kinds: EX },
    { key: "birth_date", label: "Date de naissance", type: "date", kinds: EX },
    { key: "birth_place", label: "Lieu de naissance", type: "text", max: 100, kinds: EX },
    { key: "nationality", label: "Nationalité", type: "text", max: 60, kinds: EX },
  ] },
  { title: "Coordonnées", fields: [
    { key: "address", label: "Adresse", type: "text", max: 300 },
    { key: "postal_code", label: "Code postal", type: "text", max: 10 },
    { key: "city", label: "Ville", type: "text", max: 100 },
    { key: "country", label: "Pays", type: "text", max: 60 },
    { key: "contact_name", label: "Contact (nom)", type: "text", max: 100, kinds: ST },
    { key: "contact_role", label: "Fonction du contact", type: "text", max: 100, kinds: ST },
    { key: "phone", label: "Téléphone", type: "text", max: 40 },
    { key: "email", label: "E-mail", type: "text", max: 200 },
    { key: "emergency_name", label: "Personne à prévenir en cas d’urgence", type: "text", max: 100, kinds: EX },
    { key: "emergency_phone", label: "Téléphone d’urgence", type: "text", max: 40, kinds: EX },
  ] },
  { title: "Métier et compétences", fields: [
    { key: "trade", label: "Corps d’état / métier", type: "text", max: 120, hint: "Ex. plomberie, électricité, maçonnerie" },
    { key: "qualifications", label: "Qualifications et certifications", type: "textarea", max: 600, hint: "Ex. Qualibat, RGE, CAP, diplômes" },
    { key: "habilitations", label: "Habilitations", type: "textarea", max: 600, hint: "Ex. CACES, habilitation électrique, travail en hauteur, SST" },
  ] },
  { title: "Contrat et tarifs", fields: [
    { key: "employment_type", label: "Statut de l’intervenant", type: "select", options: EMPLOYMENT, kinds: EX },
    { key: "agency_name", label: "Agence d’intérim", type: "text", max: 120, kinds: EX },
    { key: "agency_contract_ref", label: "Réf. du contrat de mission", type: "text", max: 80, kinds: EX },
    { key: "pay_mode", label: "Mode de tarification", type: "select", options: [["hourly", "À l’heure"], ["daily", "À la journée"], ["fixed", "Forfait"]] },
    { key: "rate_ht", label: "Tarif HT (€)", type: "number" },
    { key: "payment_terms_days", label: "Délai de paiement (jours)", type: "number" },
    { key: "contract_ref", label: "Réf. du contrat / marché", type: "text", max: 80 },
    { key: "mission_start", label: "Début de mission", type: "date" },
    { key: "mission_end", label: "Fin de mission", type: "date" },
    { key: "dc4_status", label: "Déclaration de sous-traitance (DC4)", type: "select", kinds: ST, options: [["non_concerne", "Non concerné"], ["a_declarer", "À déclarer"], ["declare", "Déclaré"], ["accepte", "Accepté par le maître d’ouvrage"]] },
  ] },
  { title: "Conformité et assurances", fields: [
    { key: "kbis_date", label: "Date du Kbis / extrait d’immatriculation", type: "date" },
    { key: "urssaf_vigilance_expires", label: "Attestation de vigilance URSSAF : valable jusqu’au", type: "date", hint: "À contrôler tous les 6 mois" },
    { key: "tax_regularity_date", label: "Attestation de régularité fiscale : date", type: "date", kinds: ST },
    { key: "decennale_insurer", label: "Assureur décennale", type: "text", max: 120, kinds: ST },
    { key: "decennale_policy", label: "N° de police décennale", type: "text", max: 60, kinds: ST },
    { key: "decennale_expires", label: "Décennale : valable jusqu’au", type: "date", kinds: ST },
    { key: "rc_insurer", label: "Assureur responsabilité civile", type: "text", max: 120 },
    { key: "rc_policy", label: "N° de police RC", type: "text", max: 60 },
    { key: "rc_expires", label: "RC : valable jusqu’au", type: "date" },
    { key: "btp_card_number", label: "N° de carte d’identification professionnelle BTP", type: "text", max: 40 },
    { key: "btp_card_expires", label: "Carte BTP : valable jusqu’au", type: "date" },
    { key: "work_permit_type", label: "Titre de séjour / autorisation de travail (type)", type: "text", max: 80, kinds: EX, hint: "Si non ressortissant de l’UE" },
    { key: "work_permit_expires", label: "Titre de séjour : valable jusqu’au", type: "date", kinds: EX },
  ] },
  { title: "Paiement", fields: [
    { key: "bank_name", label: "Banque", type: "text", max: 100 },
    { key: "iban", label: "IBAN", type: "text", max: 40 },
    { key: "bic", label: "BIC", type: "text", max: 15 },
  ] },
  { title: "Notes", fields: [{ key: "notes", label: "Notes internes", type: "textarea", max: 2000 }] },
];

export const fieldsFor = (kind: WorkerKind) => SECTIONS.map((s) => ({ ...s, fields: s.fields.filter((f) => !f.kinds || f.kinds.includes(kind)) })).filter((s) => s.fields.length > 0);
const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);

/** Valide les champs saisis et renvoie la ligne à enregistrer (chaînes vides pour le texte, null pour dates et nombres absents). */
export function normalizeWorker(kind: WorkerKind, raw: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const f of ALL_FIELDS) {
    if (f.kinds && !f.kinds.includes(kind)) continue;
    const v = raw[f.key];
    const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v);
    if (f.type === "date") {
      if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`${f.label} : date invalide.`);
      out[f.key] = s || null;
    } else if (f.type === "number") {
      if (!s) { out[f.key] = null; continue; }
      const n = Number(s.replace(",", "."));
      if (!Number.isFinite(n) || n < 0) throw new Error(`${f.label} : nombre invalide.`);
      if (f.key === "payment_terms_days" && (!Number.isInteger(n) || n > 180)) throw new Error("Délai de paiement : entre 0 et 180 jours.");
      out[f.key] = n;
    } else if (f.type === "select") {
      if (s && !f.options?.some(([val]) => val === s)) throw new Error(`${f.label} : choix invalide.`);
      out[f.key] = s || (f.key === "pay_mode" ? "hourly" : f.key === "dc4_status" ? "non_concerne" : "");
    } else {
      if (f.required && !s) throw new Error(`${f.label} : obligatoire.`);
      if (s.length > (f.max ?? 300)) throw new Error(`${f.label} : trop long.`);
      out[f.key] = s;
    }
  }
  const siret = String(out["siret"] ?? "").replace(/\s/g, "");
  if (siret && !/^\d{14}$/.test(siret)) throw new Error("SIRET : 14 chiffres attendus.");
  if (siret) out["siret"] = siret;
  const email = String(out["email"] ?? "");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail invalide.");
  const iban = String(out["iban"] ?? "").replace(/\s/g, "").toUpperCase();
  if (iban && !/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) throw new Error("IBAN invalide.");
  if (iban) out["iban"] = iban;
  if (out["mission_start"] && out["mission_end"] && String(out["mission_end"]) < String(out["mission_start"])) throw new Error("La fin de mission précède son début.");
  if (kind === "extra" && !out["display_name"]) out["display_name"] = [out["first_name"], out["last_name"]].filter(Boolean).join(" ");
  return out;
}

export type Issue = { label: string; level: "expired" | "soon" | "missing" };
const dayDiff = (iso: string, today: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

/** Pièces à surveiller : périmées, bientôt périmées (30 jours) ou manquantes pour un sous-traitant. */
export function complianceIssues(kind: WorkerKind, w: Record<string, string | null | undefined>, today: string): Issue[] {
  const checks: Array<{ key: string; label: string; required: boolean }> = [
    { key: "urssaf_vigilance_expires", label: "Attestation de vigilance URSSAF", required: kind === "sous_traitant" },
    { key: "decennale_expires", label: "Assurance décennale", required: kind === "sous_traitant" },
    { key: "rc_expires", label: "Assurance RC", required: false },
    { key: "btp_card_expires", label: "Carte BTP", required: false },
    { key: "work_permit_expires", label: "Titre de séjour", required: false },
  ];
  const issues: Issue[] = [];
  for (const c of checks) {
    const v = w[c.key];
    if (!v) { if (c.required) issues.push({ label: `${c.label} : non renseignée`, level: "missing" }); continue; }
    const d = dayDiff(v, today);
    if (d < 0) issues.push({ label: `${c.label} périmée`, level: "expired" });
    else if (d <= 30) issues.push({ label: `${c.label} expire dans ${d} j`, level: "soon" });
  }
  if (w["mission_end"] && dayDiff(w["mission_end"], today) < 0 && w["status"] !== "archive") issues.push({ label: "Mission terminée : pensez à archiver", level: "soon" });
  return issues;
}
