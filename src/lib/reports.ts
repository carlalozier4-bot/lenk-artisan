import { z } from "zod";

/** Comptes rendus de journée : règles pures (statuts, droits de voir et de décider, nettoyage du texte). */
export const REPORT_MAX = 6000;
export type ReportStatus = "pending" | "approved" | "rejected";
export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = { pending: "En attente de validation", approved: "Publié au client", rejected: "Refusé" };
export type ReportAuthorKind = "dirigeant" | "salarie" | "externe";
export const AUTHOR_LABEL: Record<ReportAuthorKind, string> = { dirigeant: "Dirigeant", salarie: "Salarié", externe: "Sous-traitant / extra" };

export type ReportActor = { userId: string; isOwner: boolean; isFinal: boolean; isManager: boolean };
export type ReportStep = { status: string; reviewer_user_id: string | null; author_user_id: string };

/** Le dirigeant et la direction / RH (validation finale) voient tout ; un responsable voit les comptes rendus de son équipe. */
export const canSeeReport = (a: ReportActor, r: Pick<ReportStep, "reviewer_user_id">) => a.isOwner || a.isFinal || (a.isManager && r.reviewer_user_id === a.userId);

/** Droit de décider (publier ou refuser). Lève une erreur claire sinon. Le dirigeant peut publier ce qu'il a lui-même relu. */
export function assertCanDecide(a: ReportActor, r: ReportStep, approve: boolean, note: string): void {
  if (r.status !== "pending") throw new Error("Ce compte rendu a déjà été traité.");
  if (r.author_user_id === a.userId && !a.isOwner) throw new Error("Vous ne pouvez pas valider votre propre compte rendu.");
  if (!canSeeReport(a, r)) throw new Error("Ce compte rendu n’est pas de votre ressort.");
  if (!approve && note.trim().length < 3) throw new Error("Indiquez le motif du refus.");
}

/** Texte propre : espaces nettoyés, sauts de ligne limités. */
export function cleanReportText(raw: string): string {
  return raw.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, REPORT_MAX);
}

export const reportDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
/** La date du compte rendu : aujourd'hui ou jusqu'à 7 jours avant (jamais dans le futur). */
export function reportDateError(date: string, today: string): string | null {
  if (date > today) return "La date du compte rendu ne peut pas être dans le futur.";
  const min = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  if (date < min) return "Le compte rendu doit concerner les 7 derniers jours.";
  return null;
}

export type ReportView = {
  id: string; projectId: string; projectName: string; date: string; text: string; original: string; edited: boolean;
  authorName: string; authorKind: ReportAuthorKind; status: ReportStatus; createdAt: string; decidedByName: string; decisionNote: string;
};
