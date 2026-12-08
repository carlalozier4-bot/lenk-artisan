import { z } from "zod";

/** Dossier salarié (RH) : règles pures, testables. */
export const CONTRACT_TYPES = ["CDI", "CDD", "Intérim", "Apprentissage", "Professionnalisation", "Autre"] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export function fullName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim().toLocaleUpperCase("fr-FR")}`.trim();
}

/**
 * Numéro de sécurité sociale (15 caractères) : format et clé de contrôle.
 * Corse : 2A et 2B comptent pour 19 et 18 dans le calcul de la clé.
 */
export function ssnError(raw: string): string | null {
  const ssn = raw.replace(/\s/g, "").toUpperCase();
  if (!ssn) return null;
  if (!/^[1278]\d{4}(\d{2}|2A|2B)\d{6}\d{2}$/.test(ssn)) return "Numéro de sécurité sociale invalide : 15 chiffres attendus (13 + clé de 2 chiffres).";
  const body = ssn.slice(0, 13).replace("2A", "19").replace("2B", "18");
  const key = 97 - Number(BigInt(body) % 97n);
  return key === Number(ssn.slice(13)) ? null : "Clé du numéro de sécurité sociale incorrecte : vérifiez la saisie.";
}

export function maskSsn(raw: string | null | undefined): string {
  const ssn = (raw ?? "").replace(/\s/g, "");
  return ssn.length >= 4 ? `${"•".repeat(ssn.length - 2)}${ssn.slice(-2)}` : "";
}

const optionalText = (max: number) => z.string().trim().max(max).default("");
const optionalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide").nullable().or(z.literal("").transform(() => null)).default(null);

export const employeeFileSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid().optional(),
  firstName: z.string().trim().min(1, "Prénom obligatoire").max(80),
  lastName: z.string().trim().min(1, "Nom obligatoire").max(80),
  birthDate: optionalDate,
  birthPlace: optionalText(120),
  nationality: optionalText(80),
  socialSecurityNumber: optionalText(25),
  address: optionalText(200),
  postalCode: optionalText(10),
  city: optionalText(100),
  phone: optionalText(30),
  email: z.string().trim().max(200).default("").refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail invalide"),
  jobTitle: optionalText(120),
  qualification: optionalText(120),
  contractType: z.enum(CONTRACT_TYPES).nullable().default(null),
  hireDate: optionalDate,
  contractEndDate: optionalDate,
  trialEndDate: optionalDate,
  weeklyHours: z.number().min(0).max(60).nullable().default(null),
  nextMedicalVisit: optionalDate,
  trade: optionalText(120),
  medicalOpinion: z.enum(["", "apte", "apte_reserves", "inapte", "a_passer"]).default(""),
  medicalOpinionDate: optionalDate,
  certifications: optionalText(500),
  emergencyContactName: optionalText(120),
  emergencyContactPhone: optionalText(30),
  payMode: z.enum(["hourly", "daily"]).default("hourly"),
  payRate: z.number().min(0).default(0),
  employerRate: z.number().min(0).default(0),
  employmentStatus: z.enum(["actif", "parti"]).default("actif"),
  workerStatus: z.enum(["salarie", "independant"]).default("salarie"),
  ownVehicle: z.boolean().default(false),
  vehicleCv: z.number().int().min(1).max(20).nullable().default(null),
  vehicleElectric: z.boolean().default(false),
  microSiret: z.string().trim().max(20).default(""),
  departureDate: optionalDate,
  departureReason: optionalText(300),
  notes: optionalText(2000),
}).superRefine((v, ctx) => {
  const ssn = ssnError(v.socialSecurityNumber);
  if (ssn) ctx.addIssue({ code: "custom", path: ["socialSecurityNumber"], message: ssn });
  if (v.contractType === "CDD" && !v.contractEndDate) ctx.addIssue({ code: "custom", path: ["contractEndDate"], message: "Date de fin obligatoire pour un CDD" });
  if (v.hireDate && v.contractEndDate && v.contractEndDate < v.hireDate) ctx.addIssue({ code: "custom", path: ["contractEndDate"], message: "Fin de contrat avant l'embauche" });
  if (v.hireDate && v.departureDate && v.departureDate < v.hireDate) ctx.addIssue({ code: "custom", path: ["departureDate"], message: "Départ avant l'embauche" });
  if (v.employmentStatus === "parti" && !v.departureDate) ctx.addIssue({ code: "custom", path: ["departureDate"], message: "Indiquez la date de départ" });
});
export type EmployeeFileInput = z.infer<typeof employeeFileSchema>;

export type EmployeeAlert = { kind: "visite_medicale" | "fin_cdd" | "fin_essai"; label: string; date: string; overdue: boolean };
type AlertSource = { employment_status?: unknown; next_medical_visit?: unknown; contract_type?: unknown; contract_end_date?: unknown; trial_end_date?: unknown };

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const asDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Échéances à surveiller pour un salarié en poste (visite médicale, fin de CDD, fin de période d'essai). */
export function employeeAlerts(e: AlertSource, today: string): EmployeeAlert[] {
  if (e.employment_status === "parti") return [];
  const out: EmployeeAlert[] = [];
  const medical = asDate(e.next_medical_visit);
  if (medical && medical <= addDays(today, 60)) out.push({ kind: "visite_medicale", label: medical < today ? "Visite médicale dépassée" : "Visite médicale à planifier", date: medical, overdue: medical < today });
  const end = asDate(e.contract_end_date);
  if (e.contract_type === "CDD" && end && end <= addDays(today, 30)) out.push({ kind: "fin_cdd", label: end < today ? "CDD terminé" : "Fin de CDD proche", date: end, overdue: end < today });
  const trial = asDate(e.trial_end_date);
  if (trial && trial >= today && trial <= addDays(today, 15)) out.push({ kind: "fin_essai", label: "Fin de période d'essai proche", date: trial, overdue: false });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
