/** Règles pures de l'espace salarié (testables). */
export const EMPLOYEE_PERMISSIONS = ["immo_collab", "timesheets", "site_logs", "clients_propose", "quotes_propose", "validator", "final_validator"] as const;
export type EmployeePermission = (typeof EMPLOYEE_PERMISSIONS)[number];
export const PERMISSION_LABELS: Record<EmployeePermission, string> = {
  immo_collab: "Espace équipe (ménages, arrivées et départs, sans les montants)",
  timesheets: "Pointage de ses heures",
  site_logs: "Journal d’activité",
  clients_propose: "Proposer des clients",
  quotes_propose: "Créer des devis de séjour",
  validator: "Responsable d’équipe (1re validation)",
  final_validator: "Validation finale (DRH / DG)",
};
export function isEmployeePermission(v: unknown): v is EmployeePermission {
  return typeof v === "string" && (EMPLOYEE_PERMISSIONS as readonly string[]).includes(v);
}

export const INVITATION_ERRORS: Record<string, string> = {
  invalide: "Ce lien d'invitation n'est pas valide : il a peut-être été remplacé par un lien plus récent. Demandez le dernier lien à votre responsable.",
  deja_utilisee: "Ce lien a déjà été utilisé. Demandez-en un nouveau à votre responsable.",
  expiree: "Ce lien a expiré (7 jours). Demandez-en un nouveau à votre responsable.",
  compte_dirigeant: "Ce compte est déjà celui d'un dirigeant d'entreprise. Utilisez une autre adresse e-mail pour rejoindre une équipe.",
  deja_membre: "Ce compte fait déjà partie d'une équipe.",
  compagnon_deja_lie: "Cette fiche salarié est déjà liée à un compte.",
};
