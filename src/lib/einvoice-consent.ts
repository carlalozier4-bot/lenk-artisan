/** Texte d'accord de l'artisan pour activer la facture électronique. Toute modification de texte = nouvelle version (nouvel accord à recueillir). */
export const EINVOICE_CONSENT_VERSION = "2026-11-v1";
export const EINVOICE_CONSENT_TEXT = [
  "Je souhaite émettre et recevoir mes factures au format électronique réglementaire par l'intermédiaire de LENK OS.",
  "Je donne mandat à LENK OS pour créer, en mon nom et pour mon entreprise, un compte auprès de la plateforme agréée B2Brouter, y enregistrer mon identité d'entreprise (nom, SIREN/SIRET, adresse, e-mail, numéro de TVA) et la déclarer à l'annuaire officiel des entreprises.",
  "J'autorise la transmission à cette plateforme des données nécessaires à l'envoi de mes factures : mes factures et les coordonnées professionnelles de mes clients destinataires.",
  "Je reste seul responsable du contenu et de l'exactitude de mes factures. LENK OS n'est pas un cabinet comptable ni un conseil juridique ou fiscal.",
  "Je peux mettre fin à cet accord à tout moment en le demandant à LENK OS ; les factures déjà transmises restent conservées conformément aux obligations légales.",
].join("\n\n");
export async function consentHash(text = EINVOICE_CONSENT_TEXT) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(text).digest("hex");
}
