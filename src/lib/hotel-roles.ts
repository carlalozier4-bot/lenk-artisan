/** Espaces par rôle : ce que voit chaque intervenant selon sa mission (moindre privilège). */
export type StaffRole = "menage" | "maintenance" | "accueil" | "tout";
export const ROLE_OF_TRADE: Record<string, StaffRole> = {
  "Ménage": "menage",
  "Blanchisserie": "menage",
  "Maintenance & bricolage": "maintenance",
  "Jardin & piscine": "maintenance",
  "Accueil & conciergerie": "accueil",
  "Petit-déjeuner & cuisine": "accueil",
};
/** Une mission inconnue ou « Autre » reçoit l'espace le plus restreint (ménage). Un salarié (sans fiche intervenant) voit tout. */
export const roleOfTrade = (trade: string | null | undefined): StaffRole => (trade === null || trade === undefined ? "tout" : ROLE_OF_TRADE[trade] ?? "menage");
export const ROLE_LABEL: Record<StaffRole, string> = {
  menage: "Espace ménage : ses interventions et les départs, sans nom de voyageur",
  maintenance: "Espace maintenance : pannes à traiter et interventions",
  accueil: "Espace accueil : arrivées, départs et paiement reçu ou non, sans montant",
  tout: "Espace complet équipe : ménages, arrivées, départs et pannes",
};
export const can = (role: StaffRole, what: "tasks" | "arrivals" | "departures" | "issues" | "fixIssues" | "guestNames"): boolean => {
  if (role === "tout") return true;
  const table: Record<StaffRole, string[]> = { menage: ["tasks", "departures", "issues_report"], maintenance: ["issues", "fixIssues"], accueil: ["arrivals", "departures", "issues", "guestNames"], tout: [] };
  return table[role].includes(what);
};
