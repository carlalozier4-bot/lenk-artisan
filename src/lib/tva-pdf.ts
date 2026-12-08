import { PackDoc } from "./pack-pdf";
import { guideBoxes, tvaChecks, type Declaration, type GuideBox } from "./tva-declaration";

const e = (n: number) => `${n.toFixed(2).replace(".", ",")} EUR`;
export const GUIDE_STEPS = [
  "Connectez-vous sur impots.gouv.fr > Espace professionnel > « Déclarer la TVA » (ou « Services > TVA » selon votre espace).",
  "Choisissez le formulaire « Déclaration de TVA CA3 » et la période concernée (mois ou trimestre).",
  "Recopiez dans chaque case le montant indiqué dans cette fiche, dans l'ordre : cadre A, puis TVA brute, puis TVA déductible.",
  "Contrôlez que les totaux calculés par le site (lignes 16, 23 et TD ou 25) sont identiques à ceux de cette fiche.",
  "Validez, puis choisissez le mode de paiement (prélèvement ou virement). Conservez l'accusé de réception et cette fiche avec vos justificatifs.",
];

/** Fiche PDF de préparation : montants case par case, contrôles, détail justificatif. */
export async function buildTvaSheet(d: Declaration, company: { name: string; siret: string }, periodicity: string, opts: { boxes?: { section: string; boxes: GuideBox[] }[]; title?: string; cards?: { label: string; value: string; tone?: "ok" | "bad" }[]; steps?: string[] } = {}) {
  const doc = await PackDoc.create(`${company.name} - TVA ${d.period.label}`);
  doc.banner(opts.title ?? "Declaration de TVA - fiche de preparation", `${company.name} - SIRET ${company.siret} - ${periodicity} - ${d.period.label}`);
  const due = d.lTD > 0;
  doc.cards(opts.cards ?? [
    { label: due ? "TVA a payer (ligne 32)" : "Credit de TVA (ligne 25)", value: e(due ? d.l32 : d.l25), tone: due ? "bad" : "ok" },
    { label: "TVA brute (ligne 16)", value: e(d.l16) },
    { label: "TVA deductible (ligne 23)", value: e(d.l23) },
  ]);
  doc.paragraph("Document d'aide a la saisie genere par LENK OS a partir de vos factures, encaissements rapproches et depenses. Il ne remplace pas votre verification : l'entreprise reste responsable de sa declaration.", 8.5, undefined);
  doc.section("Pas a pas sur le site des impots");
  doc.table([{ key: "n", label: "N", w: 1 }, { key: "t", label: "Etape", w: 14 }], (opts.steps ?? GUIDE_STEPS).map((t, i) => ({ n: i + 1, t })));
  doc.section("Cases a remplir");
  for (const s of opts.boxes ?? guideBoxes(d)) {
    doc.paragraph(s.section, 10);
    doc.table([{ key: "c", label: "Case", w: 2 }, { key: "l", label: "Libelle", w: 8 }, { key: "ht", label: "Base HT", w: 3, align: "right" }, { key: "v", label: "Montant", w: 3, align: "right" }, { key: "n", label: "Remarque", w: 7 }],
      s.boxes.map((b) => ({ c: b.code, l: b.label, ht: b.ht !== undefined ? e(b.ht) : "", v: b.tva !== undefined ? e(b.tva) : b.amount !== undefined ? e(b.amount) : "", n: b.note ?? "" })));
  }
  doc.section("Controles avant validation");
  if (!opts.boxes) doc.checks(tvaChecks(d));
  doc.section("TVA collectee : detail justificatif");
  doc.table([{ key: "d", label: "Date", w: 3 }, { key: "i", label: "Facture", w: 3 }, { key: "c", label: "Client", w: 5 }, { key: "w", label: "Fait generateur", w: 6 }, { key: "h", label: "HT", w: 3, align: "right" }, { key: "t", label: "TVA", w: 3, align: "right" }],
    d.lines.map((l) => ({ d: l.date.split("-").reverse().join("/"), i: l.invoice, c: l.client, w: l.why, h: e(l.ht), t: e(l.tva) })), { empty: "Aucune TVA collectee sur la periode." });
  doc.section("TVA deductible : detail justificatif");
  doc.table([{ key: "d", label: "Date", w: 3 }, { key: "f", label: "Fournisseur", w: 6 }, { key: "l", label: "Libelle", w: 8 }, { key: "t", label: "TVA", w: 3, align: "right" }],
    d.deductible.map((l) => ({ d: l.date.split("-").reverse().join("/"), f: l.supplier, l: l.label, t: e(l.tva) })), { empty: "Aucune TVA deductible sur la periode." });
  if (d.autoReceived.length) {
    doc.section("Autoliquidation (sous-traitance recue)");
    doc.table([{ key: "f", label: "Sous-traitant", w: 6 }, { key: "l", label: "Libelle", w: 8 }, { key: "h", label: "HT", w: 3, align: "right" }, { key: "t", label: "TVA autoliquidee", w: 4, align: "right" }], d.autoReceived.map((a) => ({ f: a.supplier, l: a.label, h: e(a.ht), t: e(a.tva) })));
  }
  if (d.flags.length) { doc.section("Points d'attention"); doc.table([{ key: "t", label: "Remarque", w: 14 }], d.flags.map((f) => ({ t: f.text }))); }
  return doc.save();
}
