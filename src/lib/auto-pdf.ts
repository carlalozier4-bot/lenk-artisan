import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Company } from "@/types/btp";
import { eurPdf, pdfSafe, wrapText } from "@/lib/documents";
import {
  DEFAULT_AUTO_SETTINGS,
  WARRANTY_MONTHS,
  type AutoRow,
  type AutoSettings,
} from "@/lib/auto";

/**
 * Bon de commande et facture de vente VO (PDF), d'après le classeur « Négoce Automobile & VO » (onglets Devis & Bon de
 * Commande et Modèle Facture). Mentions : TVA sur la marge (sans TVA apparente), garantie légale, contrôle technique, acompte.
 */
export type SalePdfKind = "commande" | "facture";

const BORDEAUX = rgb(0.478, 0.122, 0.169),
  INK = rgb(0.11, 0.122, 0.137),
  MUTED = rgb(0.357, 0.392, 0.439),
  LINE = rgb(0.86, 0.87, 0.89),
  SOFT = rgb(0.957, 0.957, 0.949);
const W = 595,
  H = 842,
  M = 42,
  CW = W - M * 2;
const n = (v: unknown) => Number(v ?? 0) || 0;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const d = (v: unknown) =>
  s(v)
    ? new Date(`${s(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : "";

export async function buildAutoSalePdf(input: {
  kind: SalePdfKind;
  company: Company;
  settings?: AutoSettings | undefined;
  sale: AutoRow;
  vehicle?: AutoRow | undefined;
  buyer?: AutoRow | undefined;
}): Promise<Uint8Array> {
  const { kind, company, sale, vehicle, buyer } = input;
  const set = input.settings ?? DEFAULT_AUTO_SETTINGS;
  const c = company as unknown as Record<string, unknown>;
  const pdf = await PDFDocument.create();
  const font: PDFFont = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(font.getCharacterSet());
  const safe = (t: unknown) => pdfSafe(s(t), ok);
  let page: PDFPage = pdf.addPage([W, H]);
  let y = H - M;
  const text = (t: unknown, x: number, size = 9, f = font, color = INK) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const right = (t: unknown, xr: number, size = 9, f = font, color = INK) => {
    const v = safe(t);
    page.drawText(v, { x: xr - f.widthOfTextAtSize(v, size), y, size, font: f, color });
  };
  const para = (t: string, size = 8, color = MUTED) => {
    for (const l of wrapText(safe(t), CW, (x) => font.widthOfTextAtSize(x, size))) {
      if (y < M + 40) {
        page = pdf.addPage([W, H]);
        y = H - M;
      }
      page.drawText(l, { x: M, y, size, font, color });
      y -= size + 3;
    }
  };

  // En-tête
  const trade = set.trade_name || company.name;
  text(trade, M, 15, bold, BORDEAUX);
  right(kind === "facture" ? "FACTURE DE VENTE VO" : "BON DE COMMANDE VO", W - M, 12, bold);
  y -= 16;
  text([company.address].filter(Boolean).join(" ") || set.showroom_address, M, 8, font, MUTED);
  right(`N° ${s(sale.ref)} · ${d(sale.sold_on)}`, W - M, 9);
  y -= 11;
  text(
    `SIRET ${s(company.siret)}${c["tva_number"] ? ` · TVA ${s(c["tva_number"])}` : ""}`,
    M,
    8,
    font,
    MUTED,
  );
  right(`N° de police ${s(vehicle?.ref)}`, W - M, 8, font, MUTED);
  y -= 11;
  text([company.phone, company.email].filter(Boolean).join(" · "), M, 8, font, MUTED);
  const receipt = set.police_receipt || s(c["qualibat_number"]);
  if (receipt) right(`Récépissé préfecture ${receipt}`, W - M, 8, font, MUTED);
  y -= 24;

  // Acquéreur
  page.drawRectangle({ x: M, y: y - 44, width: CW, height: 54, color: SOFT });
  text("ACQUÉREUR", M + 10, 8, bold, MUTED);
  y -= 13;
  text(s(buyer?.name) || s(sale.buyer_name), M + 10, 10, bold);
  y -= 12;
  text([buyer?.address, buyer?.city].map(s).filter(Boolean).join(", "), M + 10, 8, font, MUTED);
  y -= 11;
  text([buyer?.phone, buyer?.email].map(s).filter(Boolean).join(" · "), M + 10, 8, font, MUTED);
  y -= 30;

  // Lignes
  const cols = [M, M + 250, M + 380, W - M];
  text("DÉSIGNATION", cols[0]!, 8, bold, MUTED);
  text("CARACTÉRISTIQUES", cols[1]!, 8, bold, MUTED);
  right("PRIX TTC", cols[3]!, 8, bold, MUTED);
  y -= 6;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: BORDEAUX });
  y -= 14;
  const carName =
    [vehicle?.make, vehicle?.model, vehicle?.version].map(s).filter(Boolean).join(" ") ||
    "Véhicule d'occasion";
  const line = (a: string, b: string, price: string) => {
    const lines = wrapText(safe(a), 240, (x) => font.widthOfTextAtSize(x, 9));
    const bl = wrapText(safe(b), 190, (x) => font.widthOfTextAtSize(x, 8));
    const rows = Math.max(lines.length, bl.length);
    for (let i = 0; i < rows; i++) {
      if (lines[i])
        page.drawText(lines[i]!, {
          x: cols[0]!,
          y,
          size: 9,
          font: i === 0 ? bold : font,
          color: INK,
        });
      if (bl[i]) page.drawText(bl[i]!, { x: cols[1]!, y, size: 8, font, color: MUTED });
      if (i === 0) right(price, cols[3]!, 9, bold);
      y -= 12;
    }
    y -= 4;
    page.drawLine({
      start: { x: M, y: y + 6 },
      end: { x: W - M, y: y + 6 },
      thickness: 0.4,
      color: LINE,
    });
    y -= 4;
  };
  line(
    carName,
    [
      `Immat. ${s(vehicle?.plate)}`,
      `VIN ${s(vehicle?.vin)}`,
      vehicle?.mileage ? `${n(vehicle.mileage).toLocaleString("fr-FR")} km` : "",
      vehicle?.first_registration ? `MEC ${d(vehicle.first_registration)}` : "",
      vehicle?.ct_date ? `CT du ${d(vehicle.ct_date)}` : "",
    ]
      .filter((x) => x && !x.endsWith(" "))
      .join(" · "),
    eurPdf(n(sale.vehicle_price)),
  );
  if (n(sale.siv_fee))
    line(
      "Forfait démarches SIV & carte grise",
      "Changement de titulaire et enregistrement ANTS",
      eurPdf(n(sale.siv_fee)),
    );
  if (s(sale.warranty)) {
    const months = WARRANTY_MONTHS[s(sale.warranty)] ?? 0;
    const end =
      months && sale.sold_on ? new Date(`${s(sale.sold_on).slice(0, 10)}T00:00:00Z`) : null;
    if (end) end.setUTCMonth(end.getUTCMonth() + months);
    line(
      `Garantie : ${s(sale.warranty)}`,
      end ? `Échéance : ${end.toLocaleDateString("fr-FR", { timeZone: "UTC" })}` : "",
      "Inclus",
    );
  }

  // Totaux
  y -= 6;
  const total = n(sale.total_ttc) || n(sale.vehicle_price) + n(sale.siv_fee);
  const deposit = n(sale.deposit);
  const totals: [string, string, boolean][] = [
    ["Total TTC véhicule & prestations", eurPdf(total), true],
  ];
  if (deposit) totals.push(["Acompte versé à la commande", `- ${eurPdf(deposit)}`, false]);
  totals.push([
    kind === "facture" && sale.status === "Payée"
      ? "Montant réglé"
      : "Reste à payer à la livraison",
    eurPdf(kind === "facture" && sale.status === "Payée" ? total : Math.max(0, total - deposit)),
    true,
  ]);
  for (const [k, v, strong] of totals) {
    text(k, M + 250, 9, strong ? bold : font);
    right(v, W - M, 10, strong ? bold : font, strong ? BORDEAUX : INK);
    y -= 15;
  }
  y -= 4;
  if (s(sale.payment_mode)) {
    text(`Mode de règlement : ${s(sale.payment_mode)}`, M, 8, font, MUTED);
    y -= 12;
  }
  if (company.iban) {
    text(
      `IBAN ${s(company.iban)}${company.bic ? ` · BIC ${s(company.bic)}` : ""}`,
      M,
      8,
      font,
      MUTED,
    );
    y -= 12;
  }
  y -= 10;

  // Mentions
  text("MENTIONS LÉGALES", M, 8, bold, MUTED);
  y -= 12;
  if (set.vat_on_margin)
    para(
      `${set.legal_mention}. TVA non apparente : elle est calculée sur la marge et ne peut pas être récupérée par l'acquéreur.`,
    );
  else if (company.tva_regime === "franchise")
    para(company.franchise_mention || "TVA non applicable, art. 293 B du CGI.");
  para(
    "Le véhicule bénéficie de la garantie légale de conformité (articles L. 217-3 et suivants du Code de la consommation) et de la garantie des vices cachés (articles 1641 et suivants du Code civil), indépendamment de toute garantie commerciale.",
  );
  para(
    "Procès-verbal de contrôle technique remis à l'acquéreur ; pour un véhicule de plus de 4 ans, il date de moins de 6 mois à la vente.",
  );
  if (kind === "commande") {
    para(
      `Bon de commande valable ${set.quote_validity_days} jours à compter de sa date. La commande devient ferme à la signature et au versement de l'acompte.`,
    );
    if (s(c["insurance_zone"])) para(`Médiateur de la consommation : ${s(c["insurance_zone"])}.`);
    y -= 18;
    text("Bon pour commande, date et signature de l'acquéreur", M, 8, bold);
    text(`Pour ${trade}`, M + 300, 8, bold);
    y -= 50;
    page.drawLine({ start: { x: M, y }, end: { x: M + 220, y }, thickness: 0.4, color: LINE });
    page.drawLine({ start: { x: M + 300, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
  }
  return pdf.save();
}
