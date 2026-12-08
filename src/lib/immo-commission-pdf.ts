import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Row } from "./immo";

const num = (v: unknown) => Number(v ?? 0) || 0;
const eur = (n: number) =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ")} EUR`;
/** Ne garde que les caractères que la police standard sait écrire (accents latins compris). */
const safe = (t: unknown) =>
  String(t ?? "")
    .replace(/[’‘]/g, "'")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "-");

/** Transactions retenues dans le relevé d'un mois (AAAA-MM), hors transactions annulées. */
export function commissionLines(transactions: Row[], month: string) {
  return transactions
    .filter((t) => t.status !== "Annulée" && String(t.act_date ?? "").startsWith(month))
    .sort((a, b) => String(a.act_date).localeCompare(String(b.act_date)));
}

/** Relevé de commissions mensuel du négociateur (PDF A4), prêt pour sa facture d'agent commercial ou sa paie. */
export async function commissionStatementPdf(input: {
  agency: string;
  agencyInfo?: string;
  negotiator: string;
  month: string;
  transactions: Row[];
}): Promise<Uint8Array> {
  const lines = commissionLines(input.transactions, input.month);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 790;
  const text = (t: string, x: number, size = 9, f = font, color = rgb(0.12, 0.16, 0.23)) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const [yy, mm] = input.month.split("-");
  const monthLabel = new Date(Number(yy), Number(mm) - 1, 1).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
  text(input.agency, 40, 14, bold);
  y -= 16;
  if (input.agencyInfo) {
    text(input.agencyInfo, 40, 8);
    y -= 14;
  }
  y -= 10;
  text(`Relevé de commissions — ${monthLabel}`, 40, 16, bold, rgb(0.12, 0.22, 0.54));
  y -= 18;
  text(`Négociateur : ${input.negotiator}`, 40, 10);
  y -= 14;
  text(`Édité le ${new Date().toLocaleDateString("fr-FR")}`, 40, 8, font, rgb(0.4, 0.45, 0.5));
  y -= 26;
  const cols = [40, 108, 250, 340, 410, 460, 510];
  const head = ["Date acte", "Référence / bien", "Montant", "Hon. HT", "Taux", "Commission HT", ""];
  page.drawRectangle({ x: 36, y: y - 4, width: 523, height: 16, color: rgb(0.91, 0.93, 0.96) });
  head.forEach((h, i) => h && text(h, cols[i]!, 8, bold));
  y -= 18;
  let totalHt = 0,
    totalCom = 0;
  for (const t of lines) {
    if (y < 80) {
      page = doc.addPage([595, 842]);
      y = 790;
    }
    const ht = num(t.fee_ht),
      com = num(t.commission_ht);
    totalHt += ht;
    totalCom += com;
    text(
      new Date(`${String(t.act_date).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR"),
      cols[0]!,
      8,
    );
    text(
      `${t.ref ?? ""} ${t.property_label ? `· ${t.property_label}` : ""}`.slice(0, 34),
      cols[1]!,
      8,
    );
    text(eur(num(t.amount)), cols[2]!, 8);
    text(eur(ht), cols[3]!, 8);
    text(`${Math.round(num(t.retrocession_rate) * 100)} %`, cols[4]!, 8);
    text(eur(com), cols[5]!, 8, bold);
    y -= 14;
    text(
      `${t.operation ?? ""} — ${t.buyer_name ?? ""} / ${t.seller_name ?? ""} — ${t.status ?? ""}`.slice(
        0,
        110,
      ),
      cols[1]!,
      7,
      font,
      rgb(0.4, 0.45, 0.5),
    );
    y -= 16;
  }
  if (lines.length === 0) {
    text("Aucune transaction ce mois-ci.", 40, 9);
    y -= 16;
  }
  y -= 8;
  page.drawLine({
    start: { x: 36, y: y + 6 },
    end: { x: 559, y: y + 6 },
    thickness: 0.6,
    color: rgb(0.8, 0.83, 0.87),
  });
  text("Total honoraires HT", 300, 9, bold);
  text(eur(totalHt), 460, 9, bold);
  y -= 14;
  text("Total commissions HT", 300, 10, bold, rgb(0.12, 0.22, 0.54));
  text(eur(totalCom), 460, 10, bold, rgb(0.12, 0.22, 0.54));
  y -= 30;
  text(
    "Document récapitulatif établi d'après les transactions enregistrées dans LENK OS. Les commissions ne sont dues qu'après",
    40,
    7,
    font,
    rgb(0.4, 0.45, 0.5),
  );
  y -= 10;
  text(
    "encaissement des honoraires par l'agence (honoraires exigibles après l'acte authentique). À rapprocher de votre contrat.",
    40,
    7,
    font,
    rgb(0.4, 0.45, 0.5),
  );
  return doc.save();
}
