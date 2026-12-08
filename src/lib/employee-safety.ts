import { z } from "zod";

/** Suivi sécurité par salarié : habilitation, EPI, norme CE, contrôle (VGP), émargement. Règles pures. */
export const MEDICAL_OPINIONS = [
  { value: "", label: "Non renseigné" },
  { value: "apte", label: "Apte" },
  { value: "apte_reserves", label: "Apte avec aménagements" },
  { value: "inapte", label: "Inapte" },
  { value: "a_passer", label: "Visite à passer" },
] as const;
export type MedicalOpinion = (typeof MEDICAL_OPINIONS)[number]["value"];
export const medicalLabel = (v: string | null | undefined) => MEDICAL_OPINIONS.find((o) => o.value === (v ?? ""))?.label ?? "Non renseigné";

const DAY = 86_400_000;
const ts = (d: string) => Date.parse(`${d}T00:00:00Z`);
const asDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export function daysLeft(date: unknown, today: string): number | null {
  const d = asDate(date);
  return d ? Math.floor((ts(d) - ts(today)) / DAY) : null;
}
export type CheckState = "a_planifier" | "ok" | "bientot" | "depasse";
/** Statut d'une échéance : dépassée, à renouveler sous 60 jours, valide, ou non planifiée. */
export function checkState(date: unknown, today: string, warnDays = 60): { state: CheckState; days: number | null; label: string } {
  const days = daysLeft(date, today);
  if (days === null) return { state: "a_planifier", days, label: "À planifier" };
  if (days < 0) return { state: "depasse", days, label: "Dépassé" };
  if (days <= warnDays) return { state: "bientot", days, label: "À renouveler" };
  return { state: "ok", days, label: "À jour" };
}

export type SafetyItem = {
  id: string; company_id: string; employee_id: string;
  habilitation_title: string; habilitation_expires_on: string | null;
  epi_name: string; ce_standard: string; epi_assigned_on: string | null; epi_last_check_on: string | null; epi_next_check_on: string | null;
  signed_on: string | null; signed_via?: "" | "papier" | "espace"; signed_at?: string | null; notes: string;
};

const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide").nullable().or(z.literal("").transform(() => null)).default(null);
export const safetyItemSchema = z.object({
  companyId: z.string().uuid(),
  employeeId: z.string().uuid(),
  id: z.string().uuid().optional(),
  habilitationTitle: z.string().trim().max(200).default(""),
  habilitationExpiresOn: optDate,
  epiName: z.string().trim().max(200).default(""),
  ceStandard: z.string().trim().max(100).default(""),
  epiAssignedOn: optDate,
  epiLastCheckOn: optDate,
  epiNextCheckOn: optDate,
  signedOn: optDate,
  notes: z.string().trim().max(1000).default(""),
}).superRefine((v, ctx) => {
  if (!v.habilitationTitle && !v.epiName) ctx.addIssue({ code: "custom", path: ["habilitationTitle"], message: "Indiquez un titre d'habilitation ou un équipement EPI" });
  if (v.epiLastCheckOn && v.epiNextCheckOn && v.epiNextCheckOn < v.epiLastCheckOn) ctx.addIssue({ code: "custom", path: ["epiNextCheckOn"], message: "La prochaine vérification précède la dernière" });
  if (v.epiName && !v.ceStandard) ctx.addIssue({ code: "custom", path: ["ceStandard"], message: "Norme CE de l'équipement à renseigner (ex. EN 397 pour un casque)" });
});

export type SafetyRow = { item: SafetyItem | null; employeeId: string; name: string; trade: string; medical: string; title: ReturnType<typeof checkState> | null; vgp: ReturnType<typeof checkState> | null; signed: boolean };
/** Un tableau lisible d'un coup : une ligne par ligne de suivi, une ligne vide pour un salarié sans suivi. */
export function safetyRows(employees: { id: string; name: string; trade?: unknown; job_title?: unknown; medical_opinion?: unknown; employment_status?: unknown }[], items: SafetyItem[], today: string): SafetyRow[] {
  const out: SafetyRow[] = [];
  for (const e of employees) {
    if (e.employment_status === "parti") continue;
    const base = { employeeId: e.id, name: e.name, trade: String(e.trade || e.job_title || ""), medical: medicalLabel(String(e.medical_opinion ?? "")) };
    const mine = items.filter((i) => i.employee_id === e.id);
    if (!mine.length) out.push({ ...base, item: null, title: null, vgp: null, signed: false });
    for (const i of mine) out.push({ ...base, item: i, title: i.habilitation_title ? checkState(i.habilitation_expires_on, today) : null, vgp: i.epi_name ? checkState(i.epi_next_check_on, today) : null, signed: Boolean(i.signed_on) });
  }
  return out;
}

export const DOC_KINDS = [
  { value: "diplome", label: "Diplôme / formation" },
  { value: "avis_aptitude", label: "Avis d’aptitude médicale" },
  { value: "habilitation", label: "Habilitation / CACES" },
  { value: "contrat", label: "Contrat / avenant" },
  { value: "identite", label: "Pièce d’identité / titre de travail" },
  { value: "autre", label: "Autre" },
] as const;
export const docKindLabel = (v: string) => DOC_KINDS.find((k) => k.value === v)?.label ?? "Autre";

export type SafetyAlert = { kind: "securite_vgp" | "securite_habilitation" | "securite_visite_medicale" | "securite_document"; refId: string; level: string; title: string; message: string };
/** Palier d'alerte d'une échéance : dépassée, sous 7 jours, sous 30 jours. Rien au-delà. */
export function alertStep(date: unknown, today: string): "depasse" | "j7" | "j30" | null {
  const d = daysLeft(date, today);
  if (d === null) return null;
  return d < 0 ? "depasse" : d <= 7 ? "j7" : d <= 30 ? "j30" : null;
}
/** Alertes à envoyer au dirigeant. Le niveau contient l'échéance : une date renouvelée déclenche de nouvelles alertes, une date inchangée n'en redéclenche pas. */
export function safetyAlertsDue(
  employees: { id: string; name: string; next_medical_visit?: unknown; employment_status?: unknown }[],
  items: SafetyItem[],
  documents: { id: string; employee_id: string; title: string; valid_until: string | null }[],
  today: string,
): SafetyAlert[] {
  const out: SafetyAlert[] = [];
  const active = new Map(employees.filter((e) => e.employment_status !== "parti").map((e) => [e.id, e]));
  const phrase = (step: string, date: string) => (step === "depasse" ? `échéance dépassée depuis le ${fr(date)}` : `échéance le ${fr(date)}`);
  for (const i of items) {
    const e = active.get(i.employee_id); if (!e) continue;
    if (i.epi_name && i.epi_next_check_on) { const st = alertStep(i.epi_next_check_on, today); if (st) out.push({ kind: "securite_vgp", refId: i.id, level: `${st}:${i.epi_next_check_on}`, title: `VGP ${st === "depasse" ? "dépassée" : "à planifier"} · ${i.epi_name} (${e.name})`, message: `Vérification de l’EPI : ${phrase(st, i.epi_next_check_on)}.` }); }
    if (i.habilitation_title && i.habilitation_expires_on) { const st = alertStep(i.habilitation_expires_on, today); if (st) out.push({ kind: "securite_habilitation", refId: i.id, level: `${st}:${i.habilitation_expires_on}`, title: `Habilitation ${st === "depasse" ? "expirée" : "à renouveler"} · ${i.habilitation_title} (${e.name})`, message: `Titre : ${phrase(st, i.habilitation_expires_on)}.` }); }
  }
  for (const e of active.values()) {
    const date = asDate(e.next_medical_visit), st = alertStep(date, today);
    if (date && st) out.push({ kind: "securite_visite_medicale", refId: e.id, level: `${st}:${date}`, title: `Visite médicale ${st === "depasse" ? "dépassée" : "à planifier"} · ${e.name}`, message: `Visite : ${phrase(st, date)}.` });
  }
  for (const d of documents) {
    if (!d.valid_until || !active.has(d.employee_id)) continue;
    const st = alertStep(d.valid_until, today), e = active.get(d.employee_id)!;
    if (st) out.push({ kind: "securite_document", refId: d.id, level: `${st}:${d.valid_until}`, title: `Document ${st === "depasse" ? "expiré" : "à renouveler"} · ${d.title} (${e.name})`, message: `Validité : ${phrase(st, d.valid_until)}.` });
  }
  return out;
}
const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
