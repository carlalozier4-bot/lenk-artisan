/** Circuit de validation à deux niveaux : responsable d'équipe (1re validation), puis direction (décision finale). */
export type Actor = { userId: string; isOwner: boolean; isFinal: boolean; isManager: boolean };
export type Step = { status: string; reviewer_user_id: string | null; proposed_by: string; first_by: string | null; source?: string };
export type Outcome = "approve" | "forward" | "reject";

/** La demande apparaît-elle dans la liste de cette personne ? */
export function canSee(a: Actor, r: Pick<Step, "status" | "reviewer_user_id">): boolean {
  if (r.status === "pending_final") return a.isOwner || a.isFinal;
  if (r.status === "pending_manager") return a.isOwner || (a.isManager && r.reviewer_user_id === a.userId);
  return false;
}

/** Que se passe-t-il quand cette personne valide ou refuse ? Lève une erreur si elle n'en a pas le droit. */
export function decide(a: Actor, r: Step, approve: boolean, note: string): Outcome {
  // Seule exception : le dirigeant relit et valide lui-même ce qu'il a dicté (entreprise individuelle, micro-entreprise ou direction) : sa relecture est le contrôle.
  if (r.proposed_by === a.userId && !(a.isOwner && r.source === "voice")) throw new Error("Vous ne pouvez pas valider votre propre demande.");
  if (!canSee(a, r)) throw new Error("Cette demande n'est pas de votre ressort.");
  if (!approve) {
    if (note.trim().length < 3) throw new Error("Indiquez le motif du refus.");
    return "reject";
  }
  if (r.status === "pending_manager" && !a.isOwner) return "forward";
  if (r.status === "pending_final" && r.first_by === a.userId && !a.isOwner) throw new Error("Vous avez déjà validé cette demande : la décision finale revient à la direction.");
  return "approve";
}
