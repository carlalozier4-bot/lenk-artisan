import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type ContractKind = "salarie" | "independant";
export type ContractData = {
  agency: { name?: string; address?: string; siret?: string; card?: string; rep?: string };
  person: {
    name?: string;
    address?: string;
    siret?: string;
    ssn?: string;
    birth?: string;
    hireDate?: string;
  };
};
const hire = BLANK_HIRE();
function BLANK_HIRE() {
  return "…………………………";
}
const BL = "…………………………";
type Sec = { h: string; p: string[] };

type Doc = { title: string; sub: string; intro: (d: ContractData) => string[]; sections: Sec[] };
const SALARIE: Doc = {
  title: "CONTRAT DE TRAVAIL À DURÉE INDÉTERMINÉE",
  sub: "Négociateur immobilier salarié : rémunération fixe + commission",
  intro: (d) => [
    `L'agence ${d.agency.name || BL}, ${d.agency.address || BL}, SIRET ${d.agency.siret || BL}, titulaire de la carte professionnelle n° ${d.agency.card || BL}, représentée par ${d.agency.rep || BL}, ci-après « l'Employeur ».`,
    `${d.person.name || BL}, né(e) le ${d.person.birth || BL}, demeurant ${d.person.address || BL}, n° de sécurité sociale ${d.person.ssn || BL}, ci-après « le Salarié ».`,
  ],
  sections: [
    {
      h: "Article 1 – Engagement et fonctions",
      p: [
        `Le Salarié est engagé à compter du ${hire} en qualité de négociateur immobilier (statut employé / agent de maîtrise, niveau ${BL}) au sein de l'agence. Il prospecte, estime, visite, négocie et assure le suivi des mandats de vente et de location qui lui sont confiés.`,
        "Le Salarié exerce sous l'autorité et sous la responsabilité de l'Employeur, qui lui délivre l'attestation d'habilitation prévue par la loi du 2 janvier 1970 (loi Hoguet) et son décret d'application. Tous les mandats sont conclus au nom de l'agence.",
      ],
    },
    {
      h: "Article 2 – Convention collective",
      p: [
        "Le présent contrat est soumis à la convention collective nationale de l'immobilier (agences immobilières, administrateurs de biens, IDCC 1527), consultable sur le lieu de travail.",
      ],
    },
    {
      h: "Article 3 – Période d'essai",
      p: [
        `Le contrat comporte une période d'essai de ${BL} mois à compter de l'embauche, renouvelable une fois dans les conditions et limites fixées par la loi et la convention collective.`,
      ],
    },
    {
      h: "Article 4 – Durée et lieu du travail",
      p: [
        `La durée hebdomadaire est de ${BL} heures. Le lieu de travail principal est ${BL}. Les visites, estimations et rendez-vous se font sur le secteur de l'agence. Les horaires tiennent compte des visites du soir et du samedi, dans le respect des durées maximales légales et des repos obligatoires.`,
      ],
    },
    {
      h: "Article 5 – Rémunération",
      p: [
        `5.1 Rémunération fixe : ${BL} € brut par mois, versée mensuellement.`,
        `5.2 Commission : en complément, le Salarié perçoit une commission égale à ${BL} % des honoraires hors taxes effectivement encaissés par l'agence pour chaque vente conclue grâce à lui, et ${BL} % des honoraires hors taxes encaissés sur chaque location, hors honoraires d'état des lieux. Le pourcentage est celui reporté dans la fiche du négociateur du logiciel de l'agence.`,
        "5.3 La commission est acquise lorsque l'opération est définitivement conclue et que les honoraires sont encaissés par l'agence ; elle est versée avec la paie du mois suivant l'encaissement. Elle est soumise aux cotisations sociales et figure sur le bulletin de paie.",
        `5.4 Objectifs éventuels : ${BL}. Toute modification des taux fait l'objet d'un avenant signé.`,
      ],
    },
    {
      h: "Article 6 – Frais professionnels et véhicule personnel",
      p: [
        "Les frais engagés pour les besoins du travail sont remboursés sur justificatifs. Si le Salarié utilise son véhicule personnel pour ses déplacements professionnels (visites, estimations, rendez-vous), l'Employeur lui rembourse des indemnités kilométriques selon le barème fiscal en vigueur, d'après les kilomètres déclarés et la puissance fiscale du véhicule. Ces indemnités, dans la limite du barème, ne sont pas soumises à cotisations.",
        "Le Salarié justifie d'une assurance couvrant l'usage professionnel de son véhicule.",
      ],
    },
    {
      h: "Article 7 – Congés, protection sociale",
      p: [
        "Le Salarié bénéficie des congés payés légaux (2,5 jours ouvrables par mois de travail effectif), de la couverture frais de santé collective et du régime de prévoyance applicables dans l'agence.",
      ],
    },
    {
      h: "Article 8 – Obligations, confidentialité, exclusivité",
      p: [
        "Le Salarié respecte la réglementation applicable à la profession (loi Hoguet, obligations d'information, lutte contre le blanchiment, protection des données personnelles) et la déontologie de l'agence. Il ne perçoit aucune somme directement des clients. Il garde confidentielles les informations de l'agence, de ses clients et de ses mandants, pendant et après le contrat.",
        "Pendant la durée du contrat, il s'interdit toute activité de négociation immobilière pour son compte ou pour un tiers.",
      ],
    },
    {
      h: "Article 9 – Rupture",
      p: [
        "Le contrat peut être rompu dans les conditions prévues par le Code du travail et la convention collective. Les commissions sur opérations conclues avant la fin du contrat et encaissées après lui restent dues au Salarié au prorata de son intervention.",
      ],
    },
    {
      h: "Article 10 – Droit applicable",
      p: ["Le présent contrat est soumis au droit français. Fait en deux exemplaires originaux."],
    },
  ],
};

const INDEP: Doc = {
  title: "CONTRAT D'AGENT COMMERCIAL INDÉPENDANT",
  sub: "Négociateur immobilier indépendant (microentreprise), rémunéré en commission",
  intro: (d) => [
    `L'agence ${d.agency.name || BL}, ${d.agency.address || BL}, SIRET ${d.agency.siret || BL}, titulaire de la carte professionnelle n° ${d.agency.card || BL}, représentée par ${d.agency.rep || BL}, ci-après « l'Agence ».`,
    `${d.person.name || BL}, entrepreneur individuel (microentreprise), SIRET ${d.person.siret || BL}, immatriculé au registre spécial des agents commerciaux (RSAC) sous le n° ${BL}, demeurant ${d.person.address || BL}, ci-après « l'Agent ».`,
  ],
  sections: [
    {
      h: "Article 1 – Objet",
      p: [
        "L'Agent est chargé, à titre de profession indépendante, de rechercher des mandats et de négocier, au nom et pour le compte de l'Agence, des opérations de vente et de location portant sur des biens immobiliers. Il agit comme mandataire de l'Agence, titulaire de la carte professionnelle, qui lui délivre l'attestation prévue par le décret n° 72-678 du 20 juillet 1972 avant toute activité. Les mandats sont signés au nom de l'Agence.",
      ],
    },
    {
      h: "Article 2 – Indépendance",
      p: [
        "L'Agent organise librement son activité, son temps et ses méthodes. Il n'existe entre les parties aucun lien de subordination : le présent contrat n'est pas un contrat de travail. L'Agent fournit son propre matériel et supporte ses charges, cotisations sociales et obligations fiscales, et déclare lui-même ses revenus.",
      ],
    },
    {
      h: "Article 3 – Obligations de l'Agent",
      p: [
        "L'Agent justifie de son immatriculation au RSAC, d'une attestation d'assurance responsabilité civile professionnelle et de sa situation à jour auprès de l'Urssaf. Il respecte la loi Hoguet, les règles de lutte contre le blanchiment et de protection des données, ainsi que les mandats et barèmes d'honoraires de l'Agence. Il ne perçoit aucune somme directement des clients.",
      ],
    },
    {
      h: "Article 4 – Rémunération",
      p: [
        `4.1 L'Agent est rémunéré exclusivement à la commission : ${BL} % des honoraires hors taxes encaissés par l'Agence sur chaque vente, et ${BL} % sur chaque location, pour les opérations qu'il a négociées. Ce pourcentage est reporté dans la fiche du négociateur du logiciel de l'Agence.`,
        "4.2 La commission est due lorsque l'opération est définitivement conclue et les honoraires encaissés par l'Agence. L'Agent établit une facture mensuelle (ou la facture est établie en son nom par l'Agence, dans le cadre d'un relevé de rétrocession qu'il valide). Elle est payée sous 30 jours.",
        "4.3 La TVA s'applique selon le régime de l'Agent ; en franchise en base, la mention « TVA non applicable, art. 293 B du CGI » figure sur la facture.",
      ],
    },
    {
      h: "Article 5 – Frais",
      p: [
        "Les frais de l'Agent (déplacements, véhicule, téléphone, publicité propre) sont à sa charge. Si l'Agence convient de lui rembourser les déplacements effectués avec son véhicule personnel, le remboursement se fait sur la base du barème kilométrique fiscal et des kilomètres déclarés, sur facture ou note de frais, avec les justificatifs.",
      ],
    },
    {
      h: "Article 6 – Durée et rupture",
      p: [
        `Le contrat est conclu pour une durée indéterminée à compter du ${BL}. Chaque partie peut y mettre fin en respectant un préavis de ${BL} mois (1 mois la première année, 2 mois la deuxième, 3 mois ensuite, sauf accord contraire plus favorable). Les commissions sur opérations conclues avant la fin du contrat restent dues.`,
      ],
    },
    {
      h: "Article 7 – Confidentialité et non-sollicitation",
      p: [
        "L'Agent garde confidentiels les fichiers clients, mandats et conditions de l'Agence. À la fin du contrat, il restitue les documents et accès. Les mandats restent la propriété de l'Agence.",
      ],
    },
    {
      h: "Article 8 – Droit applicable",
      p: ["Le présent contrat est soumis au droit français. Fait en deux exemplaires originaux."],
    },
  ],
};

function wrap(text: string, font: PDFFont, size: number, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) > max && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}
const clean = (s: string) =>
  s
    .replace(/\u2026/g, "...")
    .replace(/[\u2019\u2018]/g, "'")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/\u2013/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

const ACCENT = rgb(0.12, 0.24, 0.21);
const GREY = rgb(0.45, 0.45, 0.45);

/** Contrat type, mis en page : bandeau de titre, parties encadrées, articles numérotés, paraphes et signatures. */
export async function contractPdf(
  kind: ContractKind,
  data: ContractData = { agency: {}, person: {} },
): Promise<Uint8Array> {
  const c = kind === "salarie" ? SALARIE : INDEP;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595,
    H = 842,
    M = 56,
    TW = W - 2 * M;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const need = (n: number) => {
    if (y - n < M + 24) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
  };
  const para = (
    t: string,
    f: PDFFont,
    size: number,
    o: { gap?: number; x?: number; color?: ReturnType<typeof rgb> } = {},
  ) => {
    const x = o.x ?? M;
    for (const l of wrap(clean(t), f, size, TW - (x - M))) {
      need(size + 4);
      page.drawText(l, { x, y: y - size, size, font: f, color: o.color ?? rgb(0.12, 0.12, 0.12) });
      y -= size + 4;
    }
    y -= o.gap ?? 4;
  };
  // Bandeau de titre
  page.drawRectangle({ x: 0, y: H - 112, width: W, height: 112, color: ACCENT });
  page.drawText(clean(c.title), { x: M, y: H - 58, size: 17, font: bold, color: rgb(1, 1, 1) });
  page.drawText(clean(c.sub), { x: M, y: H - 80, size: 10, font, color: rgb(0.88, 0.93, 0.9) });
  page.drawText("MODELE D'EXEMPLE - a faire valider par un juriste avant signature", {
    x: M,
    y: H - 99,
    size: 8,
    font,
    color: rgb(0.88, 0.93, 0.9),
  });
  y = H - 112 - 26;
  // Parties
  para("ENTRE LES SOUSSIGNES", bold, 10, { gap: 6, color: ACCENT });
  const parties = c.intro(data);
  parties.forEach((t, i) => {
    const lines = wrap(clean(t), font, 10, TW - 24);
    const h = lines.length * 14 + 16;
    need(h + 8);
    page.drawRectangle({
      x: M,
      y: y - h,
      width: TW,
      height: h,
      borderColor: rgb(0.75, 0.78, 0.77),
      borderWidth: 0.7,
      color: rgb(0.97, 0.98, 0.98),
    });
    page.drawRectangle({ x: M, y: y - h, width: 4, height: h, color: ACCENT });
    lines.forEach((l, k) => page.drawText(l, { x: M + 14, y: y - 18 - k * 14, size: 10, font }));
    y -= h + 6;
    if (i === 0) para("ET", bold, 9, { gap: 2, x: M + 8, color: GREY });
  });
  para("Il a ete convenu ce qui suit :", font, 10, { gap: 10 });
  // Articles
  for (const s of c.sections) {
    need(48);
    const m = /^(Article \d+)\s*[-\u2013]\s*(.*)$/.exec(s.h);
    page.drawRectangle({ x: M, y: y - 17, width: TW, height: 17, color: rgb(0.92, 0.95, 0.94) });
    page.drawText(clean(s.h), { x: M + 6, y: y - 12.5, size: 10.5, font: bold, color: ACCENT });
    void m;
    y -= 24;
    s.p.forEach((t) => para(t, font, 10, { gap: 5 }));
    y -= 4;
  }
  // Signatures
  need(150);
  y -= 8;
  para(`Fait a ${BL}, le ${BL}, en deux exemplaires originaux.`, font, 10, { gap: 10 });
  const half = TW / 2;
  const who = kind === "salarie" ? ["L'Employeur", "Le Salarie"] : ["L'Agence", "L'Agent"];
  who.forEach((w, i) => {
    const x = M + i * half;
    page.drawRectangle({
      x,
      y: y - 96,
      width: half - 12,
      height: 96,
      borderColor: rgb(0.6, 0.62, 0.62),
      borderWidth: 0.7,
    });
    page.drawText(clean(w), { x: x + 8, y: y - 15, size: 10, font: bold, color: ACCENT });
    page.drawText(clean("Signature precedee de la mention"), {
      x: x + 8,
      y: y - 29,
      size: 8,
      font,
      color: GREY,
    });
    page.drawText(clean("\u00ab Lu et approuve \u00bb"), {
      x: x + 8,
      y: y - 40,
      size: 8,
      font,
      color: GREY,
    });
  });
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    if (i > 0) p.drawRectangle({ x: 0, y: H - 10, width: W, height: 10, color: ACCENT });
    p.drawLine({
      start: { x: M, y: 40 },
      end: { x: W - M, y: 40 },
      thickness: 0.5,
      color: rgb(0.8, 0.8, 0.8),
    });
    p.drawText(clean(`${c.title} - page ${i + 1}/${pages.length}`), {
      x: M,
      y: 27,
      size: 7.5,
      font,
      color: GREY,
    });
    p.drawText("Paraphes : ________  ________", {
      x: W - M - 120,
      y: 27,
      size: 7.5,
      font,
      color: GREY,
    });
  });
  return doc.save();
}

export async function downloadContract(kind: ContractKind, data?: ContractData) {
  const bytes = await contractPdf(kind, data);
  const slug = (data?.person.name ?? "").trim().replace(/\W+/g, "-");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  a.download = `${kind === "salarie" ? "contrat-negociateur-salarie" : "contrat-agent-commercial"}${slug ? `-${slug}` : "-exemple"}.pdf`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(a.href);
  }, 4000);
}
