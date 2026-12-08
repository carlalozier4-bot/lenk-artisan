import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { STATE_LABEL } from "./einvoice";

export type TransmissionProof = {
  companyName: string; siret: string; invoiceNumber: string; clientName: string; totalTtc: number;
  platformRef: string; sentAt: string | null; state: string; checkedAt: string | null; sandbox: boolean;
};
const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} EUR`;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" }) : "non renseigné");
/** Découpe un texte en lignes qui tiennent dans la largeur donnée. */
function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = []; let line = "";
  for (const w of text.split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (width(t) > max && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line); return out;
}
/**
 * Attestation de transmission : trace, dans LENK OS, de l'envoi de la facture par la plateforme. Elle reprend ce que la plateforme a communiqué
 * (référence, date, statut). Ce n'est ni la facture ni une certification : en bac à sable elle le dit expressément.
 */
export async function buildTransmissionProof(p: TransmissionProof): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), page = doc.addPage([595, 842]), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let y = 780; const x = 50, w = (f: typeof font, size: number) => (s: string) => f.widthOfTextAtSize(s, size);
  const draw = (text: string, o: { size?: number; b?: boolean; color?: [number, number, number] } = {}) => {
    const size = o.size ?? 11, f = o.b ? bold : font;
    for (const l of wrap(text, 495, w(f, size))) { page.drawText(l, { x, y, size, font: f, color: rgb(...(o.color ?? [0.1, 0.1, 0.1])) }); y -= size + 5; }
  };
  draw("Attestation de transmission par facture électronique", { size: 16, b: true }); y -= 8;
  if (p.sandbox) { draw("ESSAI (bac à sable) : transmission de test, sans valeur légale ni fiscale.", { b: true, color: [0.7, 0.2, 0.1] }); y -= 6; }
  draw(`Entreprise émettrice : ${p.companyName}${p.siret ? ` (SIRET ${p.siret})` : ""}`);
  draw(`Facture : ${p.invoiceNumber}`);
  draw(`Client : ${p.clientName}`);
  draw(`Montant TTC : ${eur(p.totalTtc)}`); y -= 6;
  draw("Transmission", { b: true });
  draw("Plateforme : B2Brouter");
  draw(`Référence de la plateforme : ${p.platformRef}`);
  draw(`Date de transmission : ${when(p.sentAt)}`);
  draw(`Statut communiqué par la plateforme : ${STATE_LABEL[p.state] ?? p.state}${p.checkedAt ? ` (relevé le ${when(p.checkedAt)})` : ""}`); y -= 10;
  draw("Ce document est une attestation de suivi établie par LENK OS d'après les informations communiquées par la plateforme. Il ne remplace pas la facture : le fichier officiel de la facture est celui de la plateforme, téléchargeable depuis LENK OS.", { size: 9, color: [0.35, 0.35, 0.35] });
  return doc.save();
}
