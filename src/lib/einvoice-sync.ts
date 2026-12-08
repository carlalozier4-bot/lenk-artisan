/** Suivi des statuts de facture électronique : quels états surveiller et quelle alerte lever. Fonctions pures, testées. */
export const WATCHED_STATES = ["new", "pending", "issued", "sent", "registered", "accepted"] as const;
export const isWatched = (state: string) => (WATCHED_STATES as readonly string[]).includes(state);
export function alertFor(state: string, invoiceNumber: string, error = ""): { level: string; title: string; message: string } | null {
  if (state === "refused") return { level: "refused", title: `Facture ${invoiceNumber} refusée par le destinataire`, message: "Le client a refusé la facture électronique. Contactez-le, corrigez si besoin, puis émettez un avoir ou une nouvelle facture." };
  if (state === "error") return { level: "error", title: `Facture ${invoiceNumber} : échec de transmission`, message: error ? `La plateforme signale : ${error}` : "La plateforme n'a pas pu remettre la facture. Vérifiez les coordonnées du client puis renvoyez-la." };
  return null;
}
