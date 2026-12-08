/** Adresse du support : VITE_SUPPORT_EMAIL si définie, sinon l'adresse par défaut de LENK OS. */
export const SUPPORT_EMAIL: string = (import.meta.env?.["VITE_SUPPORT_EMAIL"] as string | undefined)?.trim() || "support@lenkos-erp.com";

export function supportMailto(company: { name?: string | null; siret?: string | null }): string | null {
  if (!SUPPORT_EMAIL) return null;
  const subject = `Demande de modification des informations — ${company.name ?? ""} (SIRET ${company.siret ?? ""})`;
  const body = "Bonjour,\n\nJe souhaite modifier les informations validées de mon entreprise.\nModification demandée :\n\nJustificatif joint (Kbis, avis de situation SIRENE, attestation d’assurance, etc.) :\n\nMerci.";
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Raccourci « Contacter le support » pour un problème d'activation de la facture électronique (le message d'erreur est repris dans le courriel). */
export function supportActivationMailto(company: { name?: string | null; siret?: string | null }, detail: string): string | null {
  if (!SUPPORT_EMAIL) return null;
  const subject = `Activation de la facture électronique — ${company.name ?? ""} (SIRET ${company.siret ?? ""})`;
  const body = `Bonjour,\n\nL'activation de la facture électronique n'a pas abouti.\nMessage affiché : ${detail}\n\nMerci de m'aider à la finaliser.`;
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
