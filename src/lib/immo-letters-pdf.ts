import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Row } from "./immo";

const num = (v: unknown) => Number(v ?? 0) || 0;
const eur = (n: number) =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ")} EUR`;
const safe = (t: unknown) =>
  String(t ?? "")
    .replace(/[’‘]/g, "'")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[^\x20-\x7E\u00a0-ÿ]/g, "-");
const frDate = (d: unknown) =>
  d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR") : "";
const DOTS = "................................";
const val = (v: unknown, fb = DOTS) => String(v ?? "").trim() || fb;

export type LetterKind =
  "conge_locataire" | "conge_bailleur" | "avenant" | "caution" | "mise_en_demeure";

export const LETTERS: { kind: LetterKind; label: string; hint: string }[] = [
  {
    kind: "mise_en_demeure",
    label: "Mise en demeure de payer",
    hint: "Loyers impayés, avant commandement de payer",
  },
  {
    kind: "conge_locataire",
    label: "Congé du locataire",
    hint: "Réponse / acte de départ du locataire",
  },
  {
    kind: "conge_bailleur",
    label: "Congé du bailleur",
    hint: "Reprise, vente ou motif légitime, à l'échéance du bail",
  },
  { kind: "avenant", label: "Avenant au bail", hint: "Modification d'une clause du bail" },
  { kind: "caution", label: "Acte de cautionnement", hint: "Engagement de la caution (art. 22-1)" },
];

export type LetterInput = {
  agency: { name: string; info?: string };
  property: Row;
  lease: Row;
  /** Montant dû (mise en demeure) */
  due?: number;
  /** Précisions libres : motif du congé, objet de l'avenant, nom de la caution… */
  extra?: string;
  /** Date de départ souhaitée (congé locataire) */
  date?: string;
};

/** Courriers locatifs préremplis. Modèles de travail : à relire et adapter, ils ne constituent pas un avis juridique. */
export async function letterPdf(kind: LetterKind, input: LetterInput): Promise<Uint8Array> {
  const { agency, property: p, lease: l } = input;
  const furnished = Boolean(p.furnished);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595,
    H = 842,
    M = 56,
    TW = W - 2 * M;
  const ink = rgb(0.12, 0.16, 0.23),
    blue = rgb(0.12, 0.22, 0.54),
    grey = rgb(0.45, 0.5, 0.55),
    soft = rgb(0.95, 0.96, 0.98);
  let page = doc.addPage([W, H]);
  let y = H - 54;
  const ensure = (h: number) => {
    if (y - h < 70) {
      page = doc.addPage([W, H]);
      y = H - 60;
    }
  };
  const text = (t: string, x: number, size = 10.5, f = font, color = ink) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const wrap = (t: string, size: number, f = font, width = TW) => {
    const out: string[] = [];
    let cur = "";
    for (const w of safe(t).split(" ")) {
      if (f.widthOfTextAtSize(cur ? `${cur} ${w}` : w, size) > width) {
        out.push(cur);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) out.push(cur);
    return out;
  };
  const para = (
    t: string,
    o: { size?: number; f?: typeof font; x?: number; after?: number } = {},
  ) => {
    const size = o.size ?? 10.5,
      x = o.x ?? M;
    for (const ln of wrap(t, size, o.f ?? font, W - M - x)) {
      ensure(size + 5);
      text(ln, x, size, o.f ?? font);
      y -= size + 4.5;
    }
    y -= o.after ?? 7;
  };
  const heading = (t: string) => {
    ensure(30);
    y -= 4;
    text(t, M, 11, bold, blue);
    y -= 17;
  };
  const box = (lines: [string, string][]) => {
    const h = lines.length * 18 + 14;
    ensure(h + 8);
    page.drawRectangle({
      x: M,
      y: y - h + 12,
      width: TW,
      height: h,
      color: soft,
      borderColor: rgb(0.85, 0.87, 0.91),
      borderWidth: 0.8,
    });
    y -= 6;
    for (const [k, v] of lines) {
      text(k, M + 12, 10, font, grey);
      text(v, M + 200, 10, bold);
      y -= 18;
    }
    y -= 10;
  };
  const sign = (labels: string[]) => {
    ensure(110);
    const w = (TW - 20 * (labels.length - 1)) / labels.length;
    labels.forEach((lb, i) => {
      const x = M + i * (w + 20);
      page.drawRectangle({
        x,
        y: y - 80,
        width: w,
        height: 84,
        borderColor: rgb(0.75, 0.78, 0.84),
        borderWidth: 0.8,
      });
      page.drawText(safe(lb), { x: x + 8, y: y - 12, size: 9, font: bold, color: grey });
    });
    y -= 96;
  };

  const tenant = val(l.tenant_name);
  const owner = val(p.owner_name);
  const address = val(p.address);
  const today = new Date().toLocaleDateString("fr-FR");
  const rent = num(l.rent_hc),
    charges = num(l.charges);
  const extra = String(input.extra ?? "").trim();

  // En-tête : expéditeur à gauche, destinataire à droite
  text(agency.name, M, 13, bold, blue);
  y -= 16;
  if (agency.info) {
    for (const ln of wrap(agency.info, 9, font, 230)) {
      text(ln, M, 9, font, grey);
      y -= 12;
    }
  }
  const top = H - 54;
  const rx = 330;
  let ry = top;
  const right = (t: string, f = font, size = 10.5) => {
    page.drawText(safe(t), { x: rx, y: ry, size, font: f, color: ink });
    ry -= size + 4;
  };
  const addressed = kind !== "avenant" && kind !== "caution";
  right(`Fait à ${DOTS.slice(0, 18)}, le ${today}`, font, 10);
  if (addressed) {
    ry -= 14;
    right("Madame, Monsieur", bold);
    right(tenant, bold);
    for (const ln of wrap(address, 10.5, font, 220)) right(ln);
  }
  y = Math.min(y, ry) - 24;
  page.drawLine({
    start: { x: M, y: y + 10 },
    end: { x: W - M, y: y + 10 },
    thickness: 0.8,
    color: rgb(0.85, 0.87, 0.91),
  });
  y -= 6;

  const subject = (t: string, mode?: string) => {
    const lines = wrap(`Objet : ${t}`, 11, bold, TW - 20);
    const h = lines.length * 15 + 12;
    ensure(h + 20);
    page.drawRectangle({ x: M, y: y - h + 12, width: TW, height: h, color: soft });
    page.drawRectangle({ x: M, y: y - h + 12, width: 3, height: h, color: blue });
    y -= 4;
    for (const ln of lines) {
      text(ln, M + 14, 11, bold);
      y -= 15;
    }
    y -= 4;
    if (mode) {
      text(mode, M + 14, 9, font, grey);
      y -= 14;
    }
    y -= 8;
  };
  const closing = (
    t = "Veuillez agréer, Madame, Monsieur, l'expression de nos salutations distinguées.",
  ) => para(t, { after: 14 });

  if (kind === "mise_en_demeure") {
    const due = input.due && input.due > 0 ? eur(input.due) : DOTS.slice(0, 16);
    subject("MISE EN DEMEURE DE PAYER", "Envoyée en lettre recommandée avec accusé de réception");
    para("Madame, Monsieur,");
    para(
      `Agissant en qualité de mandataire de ${owner}, bailleur du logement situé ${address}, nous constatons que les sommes ci-dessous n'ont pas été réglées :`,
    );
    box([
      ["Loyer mensuel hors charges", eur(rent)],
      ["Provision sur charges", eur(charges)],
      ["Période concernée", val(extra, DOTS.slice(0, 20))],
      ["Somme restant due à ce jour", due],
    ]);
    para(
      "Nous vous mettons en demeure de régler cette somme dans un délai de 8 jours à compter de la réception du présent courrier.",
    );
    heading("Conséquences d'un défaut de paiement");
    para(
      "Votre bail comporte une clause résolutoire. À défaut de paiement dans le délai indiqué, le bailleur pourra faire délivrer par commissaire de justice un commandement de payer visant cette clause. Si ce commandement reste sans effet pendant 6 semaines, le bail pourra être résilié de plein droit et une procédure d'expulsion engagée, avec les frais correspondants à votre charge.",
    );
    heading("Vous rencontrez des difficultés ?");
    para(
      "Contactez-nous sans délai afin d'examiner un échéancier. Vous pouvez aussi solliciter le fonds de solidarité pour le logement ou l'ADIL de votre département.",
    );
    closing();
  } else if (kind === "conge_locataire") {
    const notice = furnished
      ? "1 mois"
      : "3 mois (réduit à 1 mois dans les cas prévus : zone tendue, mutation, perte d'emploi, RSA, raison de santé...)";
    subject("CONGÉ DU LOCATAIRE");
    para("Madame, Monsieur,");
    para(
      `Je soussigné(e) ${tenant}, locataire du logement situé ${address}, en vertu du bail pris à effet le ${val(frDate(l.start_on), DOTS.slice(0, 14))}, vous informe de ma décision de mettre fin à ce bail.`,
    );
    box([
      ["Date de départ souhaitée", val(frDate(input.date), DOTS.slice(0, 18))],
      ["Préavis applicable", furnished ? "1 mois" : "3 mois (ou 1 mois, cas prévus)"],
    ]);
    para(
      `Le délai de préavis est de ${notice}. Il court à compter de la réception du présent courrier. ${extra ? `Motif de réduction du préavis : ${extra} (justificatif joint).` : "Motif de réduction du préavis, le cas échéant (justificatif joint) : ........................"}`,
    );
    para(
      "Je vous remercie de fixer avec moi la date de l'état des lieux de sortie. Adresse pour la restitution du dépôt de garantie : ........................................",
    );
    closing("Veuillez agréer, Madame, Monsieur, mes salutations distinguées.");
    sign(["Signature du locataire"]);
    para(
      "À envoyer par lettre recommandée avec accusé de réception, signification par commissaire de justice, ou remise en main propre contre récépissé ou émargement.",
      { size: 8.5 },
    );
  } else if (kind === "conge_bailleur") {
    subject("CONGÉ DONNÉ PAR LE BAILLEUR", "Envoyé en lettre recommandée avec accusé de réception");
    para("Madame, Monsieur,");
    para(
      `Nous, ${agency.name}, agissant au nom et pour le compte de ${owner}, propriétaire du logement situé ${address}, vous notifions le congé de votre bail pris à effet le ${val(frDate(l.start_on), DOTS.slice(0, 14))}, pour son échéance du ${val(frDate(l.end_on), DOTS.slice(0, 14))}.`,
    );
    box([
      ["Motif du congé", val(extra, "reprise / vente / motif légitime")],
      ["Préavis", furnished ? "3 mois avant l'échéance" : "6 mois avant l'échéance"],
    ]);
    heading("Précisions selon le motif");
    para(
      "Reprise pour habiter : nom, adresse et lien de parenté du bénéficiaire : ........................................",
    );
    para(
      "Vente : la présente lettre vaut offre de vente au profit du locataire. Prix : ................ EUR, valable 2 mois à compter de la réception.",
    );
    para(
      "Motif légitime et sérieux : à détailler (inexécution d'une obligation du bail, etc.) : ........................................",
    );
    para(
      "Vous devrez avoir quitté les lieux à l'échéance du préavis. Nous restons à votre disposition pour convenir de la date de l'état des lieux de sortie.",
    );
    closing("Veuillez agréer, Madame, Monsieur, nos salutations distinguées.");
    para(
      "Le congé doit être adressé à chacun des cotitulaires du bail. Il n'est valable que délivré à l'échéance du bail avec un motif.",
      { size: 8.5 },
    );
  } else if (kind === "avenant") {
    y += 10;
    text("AVENANT AU CONTRAT DE LOCATION", M, 15, bold, blue);
    y -= 28;
    para(`Entre ${owner}, bailleur, représenté par ${agency.name}, et ${tenant}, locataire,`);
    para(
      `il est convenu ce qui suit, au bail du logement situé ${address}, pris à effet le ${val(frDate(l.start_on), DOTS.slice(0, 14))}.`,
    );
    box([
      ["Loyer actuel hors charges", eur(rent)],
      ["Provision sur charges", eur(charges)],
    ]);
    heading("Article 1 - Objet de l'avenant");
    para(
      val(
        extra,
        "............................................................................................",
      ),
    );
    heading("Article 2 - Date d'effet");
    para("Le ................................");
    heading("Article 3 - Autres clauses");
    para("Toutes les autres clauses et conditions du bail demeurent inchangées.");
    para(`Fait en deux exemplaires à ${DOTS.slice(0, 18)}, le ${today}`, { after: 12 });
    sign(["Le bailleur (ou son mandataire)", "Le locataire"]);
  } else {
    y += 10;
    text("ACTE DE CAUTIONNEMENT", M, 15, bold, blue);
    y -= 17;
    text("Bail d'habitation - article 22-1 de la loi du 6 juillet 1989", M, 9.5, font, grey);
    y -= 26;
    box([
      ["Logement", address],
      ["Locataire", tenant],
      ["Bailleur", owner],
      ["Loyer mensuel (hors charges)", eur(rent)],
      ["Charges", eur(charges)],
    ]);
    para(
      "Le loyer est révisable chaque année selon l'indice de référence des loyers (IRL), dans les conditions prévues au bail.",
    );
    heading("Engagement de la caution");
    para(
      `Je soussigné(e) ${val(extra, "(nom, prénom, adresse, date et lieu de naissance)")}, me porte caution solidaire de ${tenant} pour le paiement du loyer, des charges et accessoires, dans la limite de ${DOTS.slice(0, 20)} (en chiffres et en lettres) et pour une durée de ${DOTS.slice(0, 16)}.`,
    );
    heading("Mention manuscrite à recopier par la caution");
    para(
      "« Je me porte caution solidaire de ........ dans la limite de la somme de ........ couvrant le paiement du principal, des intérêts et, le cas échéant, des pénalités ou intérêts de retard et pour la durée de ........, dans les limites fixées à l'engagement. En renonçant au bénéfice de discussion défini à l'article 2298 du code civil et en m'obligeant solidairement avec ........, je m'engage à rembourser le créancier sans pouvoir exiger qu'il poursuive préalablement ........ »",
      { f: font, x: M + 14 },
    );
    heading("Informations remises");
    para(
      "Je reconnais avoir reçu un exemplaire du contrat de bail et avoir pris connaissance du texte de l'article 22-1 de la loi du 6 juillet 1989 (à reproduire intégralement dans la version signée). Aucune caution n'est possible si le bailleur a souscrit une assurance garantissant les loyers impayés, sauf si le locataire est étudiant ou apprenti.",
    );
    para(`Fait à ${DOTS.slice(0, 18)}, le ${DOTS.slice(0, 14)}`, { after: 12 });
    sign(["Signature de la caution"]);
  }

  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({
      start: { x: M, y: 48 },
      end: { x: W - M, y: 48 },
      thickness: 0.6,
      color: rgb(0.85, 0.87, 0.91),
    });
    pg.drawText(
      "Modèle de travail à relire et adapter à la situation - ne constitue pas un avis juridique.",
      { x: M, y: 34, size: 7.5, font, color: grey },
    );
    pg.drawText(`${i + 1} / ${pages.length}`, {
      x: W - M - 24,
      y: 34,
      size: 7.5,
      font,
      color: grey,
    });
  });
  return doc.save();
}

export type VisitSlipPdfInput = {
  agency: { name: string; info?: string };
  negotiator?: string;
  visitedAt: string;
  visitor: { name: string; phone?: string; email?: string };
  property: string;
  signaturePng: string;
  feedback?: { interest?: number | null; positive?: string; negative?: string; price?: string };
};

/** Bon de visite signé en PDF : engagement du visiteur, signature, et compte rendu s'il est renseigné. */
export async function visitSlipPdf(i: VisitSlipPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  const M = 56,
    ink = rgb(0.12, 0.16, 0.23),
    blue = rgb(0.12, 0.22, 0.54),
    grey = rgb(0.45, 0.5, 0.55);
  let y = 786;
  const put = (t: string, size = 10.5, f = font, color = ink, x = M) => {
    page.drawText(safe(t), { x, y, size, font: f, color });
    y -= size + 5;
  };
  const para = (t: string, size = 10.5) => {
    let cur = "";
    for (const w of safe(t).split(" ")) {
      if (font.widthOfTextAtSize(cur ? `${cur} ${w}` : w, size) > 483) {
        put(cur, size);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) put(cur, size);
    y -= 6;
  };
  put(i.agency.name, 13, bold, blue);
  if (i.agency.info) put(i.agency.info, 9, font, grey);
  y -= 14;
  put("BON DE VISITE", 18, bold, blue);
  y -= 6;
  const rows: [string, string][] = [
    ["Date de la visite", new Date(i.visitedAt).toLocaleString("fr-FR")],
    ["Bien visité", i.property || "-"],
    ["Visiteur", i.visitor.name],
    ["Contact", [i.visitor.phone, i.visitor.email].filter(Boolean).join(" - ") || "-"],
    ["Visite réalisée par", i.negotiator || "-"],
  ];
  const h = rows.length * 18 + 12;
  page.drawRectangle({
    x: M,
    y: y - h + 14,
    width: 483,
    height: h,
    color: rgb(0.95, 0.96, 0.98),
    borderColor: rgb(0.85, 0.87, 0.91),
    borderWidth: 0.8,
  });
  y -= 4;
  for (const [k, v] of rows) {
    page.drawText(safe(k), { x: M + 12, y, size: 10, font, color: grey });
    page.drawText(safe(v).slice(0, 70), { x: M + 170, y, size: 10, font: bold, color: ink });
    y -= 18;
  }
  y -= 18;
  para(
    `Je reconnais avoir visité ce bien par l'intermédiaire de ${i.agency.name} et m'engage à ne pas traiter directement avec le propriétaire ou un autre intermédiaire pour ce bien sans passer par l'agence.`,
  );
  y -= 4;
  put("Signature du visiteur", 9.5, bold, grey);
  y -= 4;
  try {
    const img = await doc.embedPng(i.signaturePng);
    const k = Math.min(220 / img.width, 90 / img.height);
    page.drawImage(img, {
      x: M,
      y: y - img.height * k,
      width: img.width * k,
      height: img.height * k,
    });
    y -= img.height * k + 14;
  } catch {
    y -= 20;
  }
  const f = i.feedback;
  if (f && (f.interest || f.positive || f.negative || f.price)) {
    y -= 8;
    put("Compte rendu de visite", 12, bold, blue);
    y -= 2;
    if (f.interest) put(`Intérêt du visiteur : ${f.interest}/5`);
    if (f.positive) para(`Points positifs : ${f.positive}`);
    if (f.negative) para(`Freins : ${f.negative}`);
    if (f.price) para(`Avis sur le prix : ${f.price}`);
  }
  page.drawLine({
    start: { x: M, y: 48 },
    end: { x: 539, y: 48 },
    thickness: 0.6,
    color: rgb(0.85, 0.87, 0.91),
  });
  page.drawText(
    "Document signé électroniquement sur l'appareil du négociateur - conservé par l'agence.",
    { x: M, y: 34, size: 7.5, font, color: grey },
  );
  return doc.save();
}
