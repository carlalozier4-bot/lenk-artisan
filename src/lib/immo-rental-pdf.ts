import { elementsFor } from "./immo-edl";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Row } from "./immo";
import type { StatementLine } from "./immo-rental";

const num = (v: unknown) => Number(v ?? 0) || 0;
const eur = (n: number) =>
  `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, " ")} EUR`;
const safe = (t: unknown) =>
  String(t ?? "")
    .replace(/[’‘]/g, "'")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "-");
const frDate = (d: unknown) =>
  d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR") : "";
const monthName = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });

type Agency = { name: string; info?: string };

/** Quittance de loyer (paiement intégral) ou reçu (paiement partiel), au nom du bailleur, établie par l'agence mandataire. */
export async function rentReceiptPdf(input: {
  agency: Agency;
  property: Row;
  lease: Row;
  call: Row;
}): Promise<Uint8Array> {
  const { call, lease, property } = input;
  const due = num(call.amount_due),
    paid = num(call.amount_paid);
  const full = paid >= due && due > 0;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 790;
  const text = (t: string, x: number, size = 10, f = font, color = rgb(0.12, 0.16, 0.23)) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  text(input.agency.name, 40, 14, bold);
  y -= 15;
  if (input.agency.info) {
    text(input.agency.info, 40, 8);
    y -= 12;
  }
  text("Agissant en qualité de mandataire du bailleur", 40, 8, font, rgb(0.4, 0.45, 0.5));
  y -= 36;
  text(
    full ? "QUITTANCE DE LOYER" : "REÇU DE PAIEMENT PARTIEL",
    40,
    18,
    bold,
    rgb(0.12, 0.22, 0.54),
  );
  y -= 20;
  text(`Période : ${monthName(String(call.period))}`, 40, 11, bold);
  y -= 30;
  text("Bailleur", 40, 9, bold);
  text("Locataire", 310, 9, bold);
  y -= 14;
  text(String(property.owner_name ?? ""), 40);
  text(String(lease.tenant_name ?? ""), 310);
  y -= 30;
  text("Logement loué", 40, 9, bold);
  y -= 14;
  text([property.address, property.city].filter(Boolean).join(", "), 40);
  y -= 34;
  page.drawRectangle({ x: 36, y: y - 4, width: 523, height: 16, color: rgb(0.91, 0.93, 0.96) });
  text("Détail", 40, 9, bold);
  text("Montant", 480, 9, bold);
  y -= 22;
  text("Loyer hors charges", 40);
  text(eur(num(call.rent_hc)), 470);
  y -= 16;
  text("Provision sur charges", 40);
  text(eur(num(call.charges)), 470);
  if (num(call["recharges"]) > 0) {
    y -= 16;
    text("Réparations refacturées (charges récupérables)", 40);
    text(eur(num(call["recharges"])), 470);
  }
  y -= 20;
  page.drawLine({
    start: { x: 40, y: y + 8 },
    end: { x: 559, y: y + 8 },
    thickness: 0.5,
    color: rgb(0.7, 0.72, 0.76),
  });
  text("Total appelé", 40, 10, bold);
  text(eur(due), 470, 10, bold);
  y -= 16;
  text(`Somme reçue le ${frDate(call.paid_on)}`, 40, 10, bold);
  text(eur(paid), 470, 10, bold);
  if (!full) {
    y -= 16;
    text("Reste dû", 40, 10, bold, rgb(0.7, 0.1, 0.1));
    text(eur(due - paid), 470, 10, bold, rgb(0.7, 0.1, 0.1));
  }
  y -= 40;
  const say = full
    ? `Je soussigné(e), ${input.agency.name}, agissant pour le compte de ${property.owner_name}, bailleur, déclare avoir reçu de ${lease.tenant_name} la somme de ${eur(paid)} au titre du loyer et des charges de la période indiquée, et lui en donne quittance, sous réserve de tous mes droits.`
    : `Je soussigné(e), ${input.agency.name}, agissant pour le compte de ${property.owner_name}, bailleur, déclare avoir reçu de ${lease.tenant_name} la somme de ${eur(paid)} à valoir sur le loyer et les charges de la période indiquée. Ce reçu ne vaut pas quittance : le solde de ${eur(due - paid)} reste dû.`;
  const words = safe(say).split(" ");
  let line = "";
  for (const w of words) {
    if ((line + " " + w).length > 95) {
      text(line, 40, 10);
      y -= 14;
      line = w;
    } else line = line ? `${line} ${w}` : w;
  }
  if (line) text(line, 40, 10);
  y -= 40;
  text(`Fait le ${new Date().toLocaleDateString("fr-FR")}`, 40, 10);
  y -= 14;
  text(`Pour le bailleur, ${input.agency.name}`, 40, 10);
  page.drawText(
    safe(
      "La quittance est remise gratuitement au locataire qui en fait la demande (loi du 6 juillet 1989, art. 21).",
    ),
    { x: 40, y: 50, size: 7, font, color: rgb(0.45, 0.5, 0.55) },
  );
  return doc.save();
}

/** Compte rendu de gestion d'un propriétaire pour un mois : loyers encaissés, honoraires de gestion, dépenses, net reversé. */
export async function ownerStatementPdf(input: {
  agency: Agency;
  owner: string;
  month: string;
  lines: StatementLine[];
  totals: { collected: number; fees: number; expenses: number; net: number };
  comment?: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  let y = 790;
  const text = (t: string, x: number, size = 9, f = font, color = rgb(0.12, 0.16, 0.23)) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const right = (t: string, xr: number, size = 9, f = font) =>
    page.drawText(safe(t), {
      x: xr - f.widthOfTextAtSize(safe(t), size),
      y,
      size,
      font: f,
      color: rgb(0.12, 0.16, 0.23),
    });
  text(input.agency.name, 40, 14, bold);
  y -= 15;
  if (input.agency.info) {
    text(input.agency.info, 40, 8);
    y -= 12;
  }
  y -= 14;
  text(`Compte rendu de gestion — ${monthName(input.month)}`, 40, 16, bold, rgb(0.12, 0.22, 0.54));
  y -= 18;
  text(`Propriétaire : ${input.owner}`, 40, 10);
  y -= 12;
  text(`Édité le ${new Date().toLocaleDateString("fr-FR")}`, 40, 8, font, rgb(0.4, 0.45, 0.5));
  y -= 26;
  page.drawRectangle({ x: 36, y: y - 4, width: 523, height: 16, color: rgb(0.91, 0.93, 0.96) });
  text("Bien", 40, 8, bold);
  right("Encaissé", 330, 8, bold);
  right("Honoraires TTC", 410, 8, bold);
  right("Dépenses", 480, 8, bold);
  right("Net reversé", 555, 8, bold);
  y -= 18;
  for (const l of input.lines) {
    text(`${l.propertyRef} ${l.address}`.slice(0, 48), 40);
    right(eur(l.collected), 330);
    right(eur(l.fees), 410);
    right(eur(l.expenses), 480);
    right(eur(l.net), 555);
    y -= 15;
  }
  y -= 4;
  page.drawLine({
    start: { x: 40, y: y + 10 },
    end: { x: 559, y: y + 10 },
    thickness: 0.5,
    color: rgb(0.7, 0.72, 0.76),
  });
  text("TOTAL", 40, 10, bold);
  right(eur(input.totals.collected), 330, 10, bold);
  right(eur(input.totals.fees), 410, 10, bold);
  right(eur(input.totals.expenses), 480, 10, bold);
  right(eur(input.totals.net), 555, 10, bold);
  y -= 40;
  text(
    `Montant à reverser au propriétaire : ${eur(input.totals.net)}`,
    40,
    12,
    bold,
    rgb(0.12, 0.22, 0.54),
  );
  y -= 24;
  text(
    "Honoraires de gestion calculés sur les sommes encaissées dans le mois, au taux prévu au mandat de gestion.",
    40,
    8,
    font,
    rgb(0.4, 0.45, 0.5),
  );
  if (input.comment?.trim()) {
    y -= 28;
    text("Commentaire de gestion", 40, 10, bold);
    for (const para of input.comment.split("\n")) {
      let line = "";
      for (const w of safe(para).split(" ")) {
        if (font.widthOfTextAtSize(`${line} ${w}`, 9) > 510) {
          y -= 13;
          text(line, 40);
          line = w;
        } else line = line ? `${line} ${w}` : w;
      }
      y -= 13;
      text(line, 40);
    }
  }
  return doc.save();
}

const ELLIPSIS = "................................";
const val = (v: unknown, fallback = ELLIPSIS) => {
  const t = String(v ?? "").trim();
  return t || fallback;
};

/**
 * Modèle de bail d'habitation (résidence principale) prérempli : parties, logement, durée, loyer, charges, dépôt de garantie,
 * révision IRL, clauses essentielles et annexes obligatoires. Les mentions inconnues restent à compléter à la main.
 * Document de travail : à faire valider (modèle type du décret n° 2015-587 du 29 mai 2015) avant signature.
 */
export async function leaseContractPdf(input: {
  agency: Agency;
  property: Row;
  lease: Row;
  /** Signature électronique du locataire (code e-mail) : ajoute une page de signatures. */
  signature?: { png: string; signedOn: string; sentTo: string };
}): Promise<Uint8Array> {
  const { property: p, lease: l } = input;
  const furnished = Boolean(p.furnished);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 800;
  const ink = rgb(0.12, 0.16, 0.23);
  const room = (h: number) => {
    if (y - h < 60) {
      page = doc.addPage([595, 842]);
      y = 800;
    }
  };
  const line = (t: string, size = 10, f = font, x = 40, color = ink) => {
    room(size + 4);
    page.drawText(safe(t), { x, y, size, font: f, color });
    y -= size + 4;
  };
  const para = (t: string, size = 9.5, f = font) => {
    let cur = "";
    for (const w of safe(t).split(" ")) {
      if (f.widthOfTextAtSize(`${cur} ${w}`, size) > 515) {
        line(cur, size, f);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) line(cur, size, f);
  };
  const title = (t: string) => {
    y -= 8;
    room(30);
    line(t, 11.5, bold, 40, rgb(0.12, 0.22, 0.54));
  };

  const rent = num(l.rent_hc),
    charges = num(l.charges),
    deposit = num(l.deposit);
  const years = furnished ? 1 : 3;
  const start = l.start_on ? frDate(l.start_on) : ELLIPSIS;
  const end = l.end_on
    ? frDate(l.end_on)
    : `${years} an${years > 1 ? "s" : ""} à compter de la prise d'effet`;

  line(
    furnished ? "CONTRAT DE LOCATION MEUBLÉE" : "CONTRAT DE LOCATION D'UN LOGEMENT VIDE",
    16,
    bold,
    40,
    rgb(0.12, 0.22, 0.54),
  );
  line(
    "Résidence principale du locataire - loi n° 89-462 du 6 juillet 1989",
    9,
    font,
    40,
    rgb(0.4, 0.45, 0.5),
  );
  line(`Établi par ${input.agency.name}, agissant en qualité de mandataire du bailleur.`, 9);

  title("1. Désignation des parties");
  line("Le bailleur", 10, bold);
  para(`Nom : ${val(p.owner_name)}   -   Adresse : ${ELLIPSIS}`);
  para(`Mandataire : ${input.agency.name}${input.agency.info ? ` (${input.agency.info})` : ""}`);
  line("Le locataire", 10, bold);
  para(`Nom : ${val(l.tenant_name)}   -   Né(e) le : ${ELLIPSIS}   à : ${ELLIPSIS}`);
  para(`E-mail : ${val(l.tenant_email)}   -   Téléphone : ${val(l.tenant_phone)}`);

  title("2. Objet du contrat : le logement");
  para(`Adresse : ${[p.address, p.city].filter(Boolean).join(", ") || ELLIPSIS}`);
  para(
    `Type : ${val(p.property_type, "logement")}   -   Surface habitable : ${p.surface ? `${String(p.surface)} m²` : ELLIPSIS}   -   Pièces principales : ${val(p.rooms)}`,
  );
  para(
    `Classe énergétique (DPE) : ${val(p.dpe_class)}   -   Équipements et annexes (cave, parking, ...) : ${ELLIPSIS}`,
  );

  title("3. Durée du contrat");
  para(`Date de prise d'effet : ${start}.`);
  para(
    `Durée : ${end}. Le contrat est renouvelé tacitement pour la même durée, sauf congé donné dans les formes et délais légaux.`,
  );

  title("4. Conditions financières");
  para(`Loyer mensuel hors charges : ${eur(rent)}.`);
  para(
    `${furnished ? "Provision" : "Provision"} sur charges : ${eur(charges)} par mois, avec régularisation annuelle sur justificatifs.`,
  );
  para(
    `Total mensuel : ${eur(rent + charges)}, payable le ${String(l.payment_day ?? 5)} de chaque mois.`,
  );
  para(
    `Dépôt de garantie : ${eur(deposit)} (maximum légal : ${furnished ? "2 mois" : "1 mois"} de loyer hors charges), non productif d'intérêts.`,
  );
  para(
    `Révision annuelle du loyer à la date anniversaire, selon l'Indice de Référence des Loyers (IRL) du trimestre ${val(l.irl_quarter, "de référence indiqué ici")}${l.irl_value ? ` (valeur : ${String(l.irl_value)})` : ""}.`,
  );

  title("5. Obligations principales");
  para(
    "Le locataire paie le loyer et les charges aux termes convenus, use paisiblement des locaux, répond des dégradations, s'assure contre les risques locatifs (attestation à fournir chaque année) et permet l'exécution des travaux nécessaires. Le bailleur remet un logement décent, assure la jouissance paisible et les réparations autres que locatives, et délivre quittance gratuitement sur demande.",
  );

  title("6. Restitution du dépôt de garantie");
  para(
    "Le dépôt est restitué dans un délai maximal d'un mois à compter de la remise des clés si l'état des lieux de sortie est conforme à celui d'entrée, de deux mois dans le cas contraire, déduction faite des sommes justifiées. Tout retard est majoré de 10 % du loyer mensuel hors charges par mois commencé.",
  );

  title("7. Congé");
  para(
    `Le locataire peut donner congé à tout moment avec un préavis de ${furnished ? "1 mois" : "3 mois (1 mois en zone tendue ou dans les cas prévus par la loi)"}. Le bailleur ne peut donner congé qu'à l'échéance du contrat, avec un préavis de ${furnished ? "3 mois" : "6 mois"} et pour un motif légitime et sérieux, de vente ou de reprise.`,
  );

  title("8. Annexes obligatoires");
  para(
    "Dossier de diagnostics techniques (DPE, risques, amiante/plomb/électricité/gaz selon le cas), état des lieux d'entrée, notice d'information, extrait du règlement de copropriété (parties privatives et communes), le cas échéant : état des risques et inventaire du mobilier (meublé).",
  );

  y -= 14;
  room(120);
  line(
    "Fait à ..........................................., le ........................  en ........ exemplaires.",
    10,
  );
  y -= 8;
  line(
    "Le bailleur (ou son mandataire)                                         Le locataire",
    10,
    bold,
  );
  line(
    "Signature précédée de « Lu et approuvé »                          Signature précédée de « Lu et approuvé »",
    8,
    font,
    40,
    rgb(0.4, 0.45, 0.5),
  );
  y -= 50;
  line(
    "Modèle prérempli : à relire, compléter et faire valider avant signature. Il ne remplace pas le conseil d'un juriste.",
    7.5,
    font,
    40,
    rgb(0.4, 0.45, 0.5),
  );
  if (input.signature) {
    page = doc.addPage([595, 842]);
    y = 780;
    line("SIGNATURE ÉLECTRONIQUE DU LOCATAIRE", 14, bold, 40, rgb(0.12, 0.22, 0.54));
    y -= 6;
    para(
      `Le locataire, ${val(l.tenant_name)}, a lu et approuvé le présent contrat, et l'a signé électroniquement le ${new Date(input.signature.signedOn).toLocaleString("fr-FR")}, après confirmation par un code à usage unique envoyé à ${input.signature.sentTo}.`,
    );
    try {
      const img = await doc.embedPng(input.signature.png);
      const k = Math.min(240 / img.width, 110 / img.height);
      page.drawImage(img, {
        x: 40,
        y: y - img.height * k,
        width: img.width * k,
        height: img.height * k,
      });
      y -= img.height * k + 16;
    } catch {
      /* signature illisible : la mention ci-dessus reste */
    }
    para(
      `Établi par ${input.agency.name}, mandataire du bailleur. Signature du bailleur ou de son mandataire : ...........................................`,
      8.5,
    );
  }
  return doc.save();
}

/** État des lieux prérempli (entrée ou sortie), à imprimer, remplir et faire signer sur place. */
export async function inspectionPdf(input: {
  agency: Agency;
  property: Row;
  lease: Row;
  kind: "Entrée" | "Sortie";
  inspection?: Row;
  /** Relevé pièce par pièce déjà fait (éléments, résumé, photos JPEG/PNG) : remplace les cases vierges. */
  filled?: {
    room: string;
    items: { item: string; nature?: string; state: string; works?: string; note: string }[];
    summary: string;
    photos: Uint8Array[];
  }[];
}): Promise<Uint8Array> {
  const { property: p, lease: l, inspection: ins } = input;
  const out = input.kind === "Sortie";
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const blue = rgb(0.12, 0.22, 0.54),
    ink = rgb(0.12, 0.16, 0.23),
    grey = rgb(0.45, 0.5, 0.55);
  let page = doc.addPage([595, 842]);
  let y = 800;
  const room = (h: number) => {
    if (y - h < 70) {
      page = doc.addPage([595, 842]);
      y = 800;
    }
  };
  const text = (t: string, x: number, size = 9.5, f = font, color = ink) =>
    page.drawText(safe(t), { x, y, size, font: f, color });
  const line = (t: string, size = 10, f = font, x = 40, color = ink) => {
    room(size + 4);
    text(t, x, size, f, color);
    y -= size + 4;
  };
  const title = (t: string) => {
    y -= 6;
    room(28);
    line(t, 11.5, bold, 40, blue);
  };
  const para = (t: string, size = 9.5) => {
    let cur = "";
    for (const w of safe(t).split(" ")) {
      if (font.widthOfTextAtSize(`${cur} ${w}`, size) > 515) {
        line(cur, size);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) line(cur, size);
  };
  const blank = (label: string, width = 515) => {
    room(18);
    text(label, 40, 9.5);
    const x0 = 40 + font.widthOfTextAtSize(safe(label), 9.5) + 6;
    page.drawLine({
      start: { x: x0, y: y - 2 },
      end: { x: 40 + width, y: y - 2 },
      thickness: 0.5,
      color: grey,
    });
    y -= 18;
  };
  const box = (x: number, label: string) => {
    page.drawRectangle({
      x,
      y: y - 1,
      width: 8,
      height: 8,
      borderColor: ink,
      borderWidth: 0.7,
    });
    text(label, x + 11, 8.5);
    return x + 11 + font.widthOfTextAtSize(label, 8.5) + 12;
  };

  line(`ÉTAT DES LIEUX ${out ? "DE SORTIE" : "D'ENTRÉE"}`, 17, bold, 40, blue);
  line(
    "Établi contradictoirement - loi n° 89-462 du 6 juillet 1989, art. 3-2 - décret n° 2016-382 du 30 mars 2016",
    8.5,
    font,
    40,
    grey,
  );
  line(`Établi par ${input.agency.name}, mandataire du bailleur.`, 9);

  title("1. Parties et logement");
  para(`Bailleur : ${val(p.owner_name)}   -   Mandataire : ${input.agency.name}`);
  para(
    `Locataire : ${val(l.tenant_name)}   -   E-mail : ${val(l.tenant_email)}   -   Téléphone : ${val(l.tenant_phone)}`,
  );
  para(`Logement : ${[p.address, p.city].filter(Boolean).join(", ") || ELLIPSIS}`);
  para(
    `Type : ${val(p.property_type, "logement")}   -   Surface : ${p.surface ? `${String(p.surface)} m²` : ELLIPSIS}   -   Pièces principales : ${val(p.rooms)}   -   Meublé : ${p.furnished ? "oui" : "non"}`,
  );
  blank(`Date de l'état des lieux : ${ins?.done_on ? frDate(ins.done_on) : ""}   Heure : `);
  blank("Présents (nom et qualité) : ");

  // Tableaux à la façon d'un état des lieux professionnel : type, n° de série, index, fonctionnement, commentaire.
  const tbl = (cols: { label: string; w: number }[], rows: string[][], minRows = 0) => {
    const total = cols.reduce((t, c) => t + c.w, 0);
    const xs: number[] = [];
    let acc = 40;
    for (const c of cols) {
      xs.push(acc);
      acc += (c.w / total) * 515;
    }
    room(18 + 16 * Math.max(rows.length, minRows));
    page.drawRectangle({ x: 40, y: y - 4, width: 515, height: 14, color: rgb(0.92, 0.94, 0.98) });
    cols.forEach((c, i) => text(c.label.toUpperCase(), xs[i]! + 3, 7.5, bold, blue));
    y -= 16;
    const all = [...rows];
    while (all.length < minRows) all.push(cols.map(() => ""));
    for (const r of all) {
      room(16);
      r.forEach((c, i) => {
        const w = (cols[i]!.w / total) * 515 - 6;
        let t = safe(c);
        while (t.length > 2 && font.widthOfTextAtSize(t, 8.5) > w) t = t.slice(0, -2);
        if (t) text(t === safe(c) ? t : `${t}...`, xs[i]! + 3, 8.5);
      });
      page.drawLine({
        start: { x: 40, y: y - 4 },
        end: { x: 555, y: y - 4 },
        thickness: 0.4,
        color: grey,
      });
      y -= 16;
    }
    y -= 4;
  };
  const g = (k: string) => String(ins?.[k as keyof typeof ins] ?? "");
  const gs = ins?.["general_state"] ? String(ins["general_state"]) : "";

  title("2. Relevés des compteurs");
  tbl(
    [
      { label: "Type de relevé", w: 3 },
      { label: "N° de série", w: 2.4 },
      { label: "Index / m3 / kWh", w: 2.2 },
      { label: "Fonctionnement", w: 2.2 },
      { label: "Commentaire", w: 3 },
    ],
    [
      ["Eau froide", "", g("water_cold"), "", ""],
      ["Eau chaude", "", g("water_hot"), "", ""],
      ["Électricité - heures pleines / base", "", g("elec_index"), "", ""],
      ["Électricité - heures creuses", "", g("elec_hc_index"), "", ""],
      ["Gaz", "", g("gas_index"), "", ""],
    ],
  );
  if (ins?.meters) para(`Autres relevés : ${String(ins.meters)}`, 9);

  title("3. Chauffage et production d'eau chaude");
  tbl(
    [
      { label: "Élément", w: 3 },
      { label: "Type / nature", w: 3 },
      { label: "État d'usure", w: 2.2 },
      { label: "Fonctionnement", w: 2.2 },
      { label: "Commentaire", w: 3 },
    ],
    [
      ["Chauffage", g("heating"), "", "", ""],
      ["Production d'eau chaude", "", "", "", ""],
    ],
  );

  title("4. Remise des clés et autres aménagements");
  tbl(
    [
      { label: "Type de clé / accès", w: 3.4 },
      { label: "Nombre", w: 1.4 },
      { label: "Remis", w: 1.4 },
      { label: "Date", w: 2 },
      { label: "Commentaire", w: 3.4 },
    ],
    [
      [
        "Porte d'entrée",
        ins?.keys_count != null ? String(ins.keys_count) : "",
        "",
        "",
        g("keys_detail"),
      ],
      ["Boîte aux lettres", "", "", "", ""],
      ["Cave / parking / garage", "", "", "", ""],
      ["Badge / télécommande / digicode", "", "", "", ""],
    ],
  );
  tbl(
    [
      { label: "Élément", w: 3.4 },
      { label: "Nature", w: 2.4 },
      { label: "État d'usure", w: 2.2 },
      { label: "Fonctionnement", w: 2.2 },
      { label: "Commentaire", w: 3 },
    ],
    [
      ["Interphone / visiophone", "", "", "", ""],
      [
        "Détecteur de fumée",
        "",
        ins?.["smoke_detector"] ? "Présent" : "",
        ins?.["smoke_detector"] ? "Testé" : "",
        "",
      ],
      ["Boîte aux lettres, volets, autres", "", "", "", ""],
    ],
  );
  if (gs) para(`État général du logement : ${gs}`, 9);

  title("5. Description pièce par pièce");
  para(
    `Pour chaque pièce et chaque élément, précisez la nature, l'état d'usure (neuf, bon état, état moyen, mauvais état) et le fonctionnement, ou rayez la case si elle est sans objet.${out ? " En sortie, comparez avec l'état des lieux d'entrée." : ""}`,
    8.5,
  );
  const n = Math.max(1, Math.round(Number(p.rooms ?? 2)) - 1);
  const rooms = [
    "Entrée / couloir",
    "Séjour",
    "Cuisine",
    ...Array.from({ length: Math.min(n, 5) }, (_, i) => `Chambre ${i + 1}`),
    "Salle de bains / salle d'eau",
    "WC",
    "Annexes (cave, parking, balcon, jardin)",
  ];
  const filled = input.filled?.length ? input.filled : undefined;
  const roomList = filled ? filled.map((f) => f.room) : rooms;
  for (const r of roomList) {
    const f = filled?.find((x) => x.room === r);
    const els = elementsFor(r);
    room(40);
    page.drawRectangle({ x: 40, y: y - 3, width: 515, height: 14, color: rgb(0.12, 0.22, 0.54) });
    text(r.toUpperCase(), 44, 10, bold, rgb(1, 1, 1));
    y -= 20;
    tbl(
      [
        { label: "Élément", w: 3.2 },
        { label: "Nature", w: 2.2 },
        { label: "État d'usure", w: 2.2 },
        { label: "Fonctionnement", w: 2.4 },
        { label: "Commentaires", w: 3.6 },
      ],
      els.map((el) => {
        const got = f?.items.find((x) => x.item === el.name);
        return [el.name, got?.nature ?? "", got?.state ?? "", got?.works ?? "", got?.note ?? ""];
      }),
    );
    if (f?.summary) para(`Résumé : ${f.summary}`, 8.5);
    if (f?.photos.length) {
      const w = 160,
        h = 120;
      let col = 0;
      for (const bytes of f.photos) {
        let img;
        try {
          img = await doc.embedJpg(bytes);
        } catch {
          try {
            img = await doc.embedPng(bytes);
          } catch {
            continue;
          }
        }
        if (col === 0) room(h + 8);
        const k = Math.min(w / img.width, h / img.height);
        page.drawImage(img, {
          x: 40 + col * 175,
          y: y - h,
          width: img.width * k,
          height: img.height * k,
        });
        col++;
        if (col === 3) {
          col = 0;
          y -= h + 8;
        }
      }
      if (col !== 0) y -= h + 8;
    }
    y -= 4;
  }

  title("6. Observations générales");
  if (ins?.remarks) para(String(ins.remarks), 9);
  for (let i = 0; i < 4; i++) blank("", 515);
  if (out) {
    title("7. Comparaison avec l'état des lieux d'entrée");
    para(
      "Dégradations imputables au locataire (hors usure normale) et montant retenu sur le dépôt de garantie, sur justificatifs :",
      9,
    );
    for (let i = 0; i < 3; i++) blank("", 515);
    para(
      `Conformité à l'entrée : ${ins ? (ins.conforming ? "conforme, aucune dégradation" : "dégradations constatées") : ELLIPSIS}. Dépôt à restituer sous 1 mois (état des lieux conforme) ou 2 mois (écarts constatés) à compter de la remise des clés.`,
      9,
    );
    blank("Adresse de réexpédition du locataire : ");
  }

  title(out ? "8. Signatures" : "7. Signatures");
  para(
    out
      ? "Fait en deux exemplaires, remis à chaque partie. Le bailleur ou son mandataire et le locataire signent après avoir vérifié l'état du logement."
      : "Fait en deux exemplaires, remis à chaque partie. Le locataire peut demander la correction ou le complément de cet état des lieux dans les 10 jours suivant sa remise (et durant le premier mois de chauffe pour l'état des éléments de chauffage).",
    9,
  );
  room(110);
  blank("Fait à : ______________________   le : ____ / ____ / ________", 515);
  y -= 6;
  text("Le bailleur ou son mandataire", 40, 9.5, bold);
  text("Le locataire", 330, 9.5, bold);
  y -= 6;
  page.drawRectangle({
    x: 40,
    y: y - 70,
    width: 230,
    height: 70,
    borderColor: grey,
    borderWidth: 0.6,
  });
  page.drawRectangle({
    x: 330,
    y: y - 70,
    width: 225,
    height: 70,
    borderColor: grey,
    borderWidth: 0.6,
  });
  y -= 80;

  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    pg.drawText(
      safe(
        `${input.agency.name} - état des lieux ${out ? "de sortie" : "d'entrée"} - ${String(l.tenant_name ?? "")} - page ${i + 1}/${pages.length}`,
      ),
      { x: 40, y: 30, size: 8, font, color: grey },
    );
  });
  return doc.save();
}
