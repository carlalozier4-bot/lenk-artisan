/** Statut de l'entreprise : choix obligatoire, sans valeur par défaut, qui configure tout le logiciel (livre de comptes ou comptabilité FEC, TVA). */
export const LEGAL_FORMS = [
  { value: "Micro-entreprise", kind: "micro" }, { value: "Entreprise individuelle (régime réel)", kind: "ei" },
  { value: "EURL", kind: "societe" }, { value: "SARL", kind: "societe" }, { value: "SAS", kind: "societe" }, { value: "SASU", kind: "societe" },
  { value: "SA", kind: "societe" }, { value: "SNC", kind: "societe" }, { value: "SELARL", kind: "societe" }, { value: "SCOP", kind: "societe" }, { value: "SCI", kind: "societe" },
  { value: "Autre société commerciale", kind: "societe" },
] as const;
export const PERIODICITIES = [
  { value: "mensuelle", label: "Mensuelle (CA3 chaque mois)" }, { value: "trimestrielle", label: "Trimestrielle (CA3 chaque trimestre)" },
  { value: "annuelle_simplifiee", label: "Réel simplifié (CA12 annuelle + acomptes)" },
] as const;
export type StatusInput = { legal_form: string; tax_regime: string; tva_regime: string; tva_periodicity: string | null | undefined };

export const legalKind = (legalForm: string) => LEGAL_FORMS.find((f) => f.value === legalForm)?.kind;
const kindOf = (legalForm: string) => LEGAL_FORMS.find((f) => f.value === legalForm)?.kind;
export const taxRegimesFor = (legalForm: string) => kindOf(legalForm) === "micro"
  ? [{ value: "micro_acre", label: "Micro ACRE" }, { value: "micro_classique", label: "Micro classique" }]
  : kindOf(legalForm) === "ei" ? [{ value: "ei_reel", label: "Entreprise individuelle au réel (impôt sur le revenu)" }]
  : kindOf(legalForm) === "societe" ? [{ value: "societe_is", label: "Société à l'IS" }] : [];

/** Retourne le premier message d'erreur, ou null si le statut est complet et cohérent. */
export function statusError(s: StatusInput): string | null {
  if (!kindOf(s.legal_form)) return "Choisissez votre statut juridique.";
  if (!taxRegimesFor(s.legal_form).some((r) => r.value === s.tax_regime)) return "Le régime fiscal ne correspond pas au statut juridique choisi.";
  if (s.tva_regime !== "franchise" && s.tva_regime !== "reel") return "Indiquez si vous êtes en franchise en base de TVA ou assujetti à la TVA.";
  if (s.tva_regime === "reel" && !PERIODICITIES.some((p) => p.value === s.tva_periodicity)) return "Choisissez la périodicité de votre déclaration de TVA.";
  return null;
}
export const statusConfirmed = (c: { status_confirmed_at?: string | null } | null | undefined) => Boolean(c?.status_confirmed_at);

/** Statut du dirigeant : détermine paie, cotisations et dividendes. Une société doit le préciser ; l'entrepreneur individuel et le micro-entrepreneur sont « exploitant ». */
export const DIRIGEANT_STATUS = [
  { value: "tns", label: "Travailleur non salarié (gérant majoritaire de SARL, associé unique d'EURL, gérant de SNC…)", hint: "Pas de bulletin de paie pour vous : votre rémunération n'est pas un salaire, cotisations TNS." },
  { value: "assimile_salarie", label: "Assimilé salarié (président de SAS ou SASU, gérant minoritaire ou égalitaire de SARL, directeur général…)", hint: "Vous pouvez avoir un bulletin de paie et un régime proche de celui d'un salarié (hors chômage)." },
] as const;
export const DIRIGEANT_PAY = [
  { value: "remuneration", label: "Rémunération (je me verse un revenu)" },
  { value: "dividendes", label: "Dividendes (je me verse des bénéfices distribués)" },
  { value: "les_deux", label: "Les deux" },
  { value: "aucune", label: "Aucune pour l'instant" },
] as const;
type ActivityFields = { legal_form?: string | null; trade_keys?: string[] | null; trades_confirmed_at?: string | null; dirigeant_status?: string | null; dirigeant_pay?: string | null; has_employees?: boolean | null; tax_regime?: string | null; micro_activity?: string | null };
/** Questions d'activité obligatoires : métiers, et pour une société le statut du dirigeant et son mode de rémunération. */
export function activityComplete(c: ActivityFields | null | undefined): boolean {
  if (!c || !c.trades_confirmed_at || !(c.trade_keys ?? []).length) return false;
  if (c.has_employees === null || c.has_employees === undefined) return false;
  if (String(c.tax_regime ?? "").startsWith("micro") && !c.micro_activity) return false;
  return legalKind(c.legal_form ?? "") !== "societe" || (Boolean(c.dirigeant_status) && Boolean(c.dirigeant_pay));
}
