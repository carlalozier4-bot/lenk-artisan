import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Company } from "@/types/btp";
import { eurPdf, pdfSafe, wrapText } from "@/lib/documents";
import { DEFAULT_AUTO_SETTINGS, type AutoSettings } from "@/lib/auto";
import { lineTotal, quoteTotals, type QuoteLine } from "@/lib/garage";
import type { GarageQuote } from "@/lib/garage.functions";

/**
 * Devis et facture d'atelier (mécanique ou carrosserie), en PDF.
 * Mentions : taux horaires, détail main-d'œuvre / pièces / peinture, TVA, validité du devis, assurance et franchise.
 */
const BORDEAUX = rgb(0.478, 0.122, 0.169),
  INK = rgb(0.11, 0.122, 0.137),
  MUTED = rgb(0.357, 0.392, 0.439),
  LINE = rgb(0.86, 0.87, 0.89),
  SOFT = rgb(0.957, 0.957, 0.949);
const W = 595,
  H = 842,
  M = 42,
  CW = W - M * 2;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const d = (v: unknown) =>
  s(v)
    ? new Date(`${s(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : "";
const qty = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

export async function buildGarageQuotePdf(input: {
  kind: "devis" | "facture";
  company: Company;
  settings?: AutoSettings | undefined;
  quote: GarageQuote;
  client?:
    | { name?: unknown; address?: unknown; city?: unknown; email?: unknown; phone?: unknown }
    | undefined;
}): Promise<Uint8Array> {
  const { kind, company, quote } = input;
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
  const newPageIf = (need: number) => {
    if (y - need < M + 30) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const para = (t: string, size = 8, color = MUTED) => {
    for (const l of wrapText(safe(t), CW, (x) => font.widthOfTextAtSize(x, size))) {
      newPageIf(size + 3);
      page.drawText(l, { x: M, y, size, font, color });
      y -= size + 3;
    }
  };

  // En-tête
  const title =
    kind === "facture"
      ? `FACTURE ${quote.workshop === "Carrosserie" ? "CARROSSERIE" : "MÉCANIQUE"}`
      : `DEVIS ${quote.workshop === "Carrosserie" ? "CARROSSERIE" : "MÉCANIQUE"}`;
  text(set.trade_name || company.name, M, 15, bold, BORDEAUX);
  right(title, W - M, 12, bold);
  y -= 16;
  text(company.address || set.showroom_address, M, 8, font, MUTED);
  right(
    kind === "facture"
      ? `N° ${quote.invoice_ref} · ${d(quote.invoiced_on)}`
      : `N° ${quote.ref} · ${d(quote.issued_on)}`,
    W - M,
    9,
  );
  y -= 11;
  text(
    `SIRET ${s(company.siret)}${c["tva_number"] ? ` · TVA ${s(c["tva_number"])}` : ""}`,
    M,
    8,
    font,
    MUTED,
  );
  if (kind === "devis" && quote.valid_until)
    right(`Valable jusqu'au ${d(quote.valid_until)}`, W - M, 8, font, MUTED);
  if (kind === "facture") right(`D'après le devis ${quote.ref}`, W - M, 8, font, MUTED);
  y -= 11;
  text([company.phone, company.email].filter(Boolean).join(" · "), M, 8, font, MUTED);
  y -= 22;

  // Client et véhicule
  page.drawRectangle({ x: M, y: y - 52, width: CW, height: 62, color: SOFT });
  text("Client", M + 10, 8, bold, MUTED);
  text("Véhicule", M + CW / 2 + 10, 8, bold, MUTED);
  y -= 12;
  text(input.client?.name ?? quote.client_name, M + 10, 10, bold);
  text(quote.vehicle_label || "—", M + CW / 2 + 10, 10, bold);
  y -= 12;
  text([input.client?.address, input.client?.city].filter(Boolean).join(" "), M + 10, 8);
  if (quote.mileage)
    text(`Kilométrage : ${quote.mileage.toLocaleString("fr-FR")} km`, M + CW / 2 + 10, 8);
  y -= 11;
  text(
    [input.client?.phone, input.client?.email].filter(Boolean).join(" · "),
    M + 10,
    8,
    font,
    MUTED,
  );
  y -= 30;

  // Lignes
  const cols = { label: M + 6, qty: M + 330, unit: M + 400, total: W - M - 6 };
  const head = () => {
    page.drawRectangle({ x: M, y: y - 4, width: CW, height: 16, color: BORDEAUX });
    page.drawText(safe("Désignation"), {
      x: cols.label,
      y: y + 1,
      size: 8,
      font: bold,
      color: rgb(1, 1, 1),
    });
    for (const [t, x] of [
      ["Qté / h", cols.qty],
      ["P.U. HT", cols.unit + 50],
      ["Total HT", cols.total],
    ] as const) {
      const v = safe(t);
      page.drawText(v, {
        x: x - bold.widthOfTextAtSize(v, 8),
        y: y + 1,
        size: 8,
        font: bold,
        color: rgb(1, 1, 1),
      });
    }
    y -= 18;
  };
  head();
  const groups: [string, QuoteLine[]][] = [
    ["Main-d'œuvre", quote.lines.filter((l) => l.kind === "mo")],
    [
      "Pièces et fournitures",
      quote.lines.filter((l) => l.kind === "piece" || l.kind === "forfait"),
    ],
    ["Peinture", quote.lines.filter((l) => l.kind === "peinture" || l.kind === "ingredients")],
  ];
  for (const [g, lines] of groups) {
    if (!lines.length) continue;
    newPageIf(30);
    text(g, cols.label, 8, bold, BORDEAUX);
    y -= 12;
    for (const l of lines) {
      const label = `${l.label}${l.ref ? ` (réf. ${l.ref})` : ""}${l.discount ? ` · remise ${l.discount} %` : ""}`;
      const wrapped = wrapText(safe(label), 300, (x) => font.widthOfTextAtSize(x, 8.5));
      newPageIf(wrapped.length * 11 + 4);
      const top = y;
      for (const w of wrapped) {
        page.drawText(w, { x: cols.label, y, size: 8.5, font, color: INK });
        y -= 11;
      }
      const yy = y;
      y = top;
      right(`${qty(l.qty)}${l.kind === "mo" || l.kind === "peinture" ? " h" : ""}`, cols.qty, 8.5);
      right(eurPdf(l.unit_price), cols.unit + 50, 8.5);
      right(eurPdf(lineTotal(l)), cols.total, 8.5);
      page.drawLine({
        start: { x: M, y: yy + 6 },
        end: { x: W - M, y: yy + 6 },
        thickness: 0.4,
        color: LINE,
      });
      y = yy - 4;
    }
    y -= 4;
  }

  // Totaux
  const t = quoteTotals(quote.lines, set.garage_vat_rate);
  newPageIf(110);
  y -= 6;
  const tot = (label: string, v: string, strong = false) => {
    text(label, cols.unit - 60, strong ? 10 : 9, strong ? bold : font);
    right(v, cols.total, strong ? 10 : 9, strong ? bold : font);
    y -= strong ? 16 : 13;
  };
  if (t.labour) tot(`Main-d'œuvre (${qty(t.hours)} h au total)`, eurPdf(t.labour));
  if (t.parts) tot("Pièces et fournitures", eurPdf(t.parts));
  if (t.paint) tot("Peinture et ingrédients", eurPdf(t.paint));
  tot("Total HT", eurPdf(t.ht));
  tot(`TVA ${qty(set.garage_vat_rate * 100)} %`, eurPdf(t.vat));
  page.drawRectangle({
    x: cols.unit - 66,
    y: y - 4,
    width: W - M - (cols.unit - 66),
    height: 18,
    color: SOFT,
  });
  tot("Total TTC", eurPdf(t.ttc), true);
  if (quote.workshop === "Carrosserie" && (quote.insurer || quote.deductible)) {
    y -= 4;
    if (quote.insurer)
      para(
        `Assurance : ${quote.insurer}${quote.claim_ref ? ` · sinistre n° ${quote.claim_ref}` : ""}${quote.expert ? ` · expert : ${quote.expert}` : ""}`,
        8.5,
        INK,
      );
    if (quote.deductible)
      para(`Franchise restant à la charge du client : ${eurPdf(quote.deductible)}`, 8.5, INK);
  }

  // Mentions
  y -= 10;
  const rates = [
    `T1 ${eurPdf(set.rate_mech_t1)}`,
    `T2 ${eurPdf(set.rate_mech_t2)}`,
    `T3 ${eurPdf(set.rate_mech_t3)}`,
    `carrosserie ${eurPdf(set.rate_body)}`,
    `peinture ${eurPdf(set.rate_paint)}`,
  ].join(" · ");
  para(`Taux horaires HT : ${rates}.`);
  if (quote.notes) para(quote.notes, 8, INK);
  if (kind === "devis") {
    para(
      "Devis gratuit, valable jusqu'à la date indiquée. Les travaux ne commencent qu'après accord écrit du client. Les pièces remplacées sont tenues à sa disposition. Tout travail supplémentaire fera l'objet d'un accord préalable.",
    );
    y -= 14;
    newPageIf(60);
    text("Bon pour accord, date et signature du client :", M, 9, bold);
    y -= 50;
  } else {
    para(
      "Facture payable à réception. En cas de retard de paiement : pénalités au taux d'intérêt légal majoré de 10 points et indemnité forfaitaire pour frais de recouvrement de 40 € (art. L441-10 du Code de commerce, clients professionnels). Pas d'escompte pour paiement anticipé.",
    );
  }
  return pdf.save();
}
