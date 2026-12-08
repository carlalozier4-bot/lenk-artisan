import { describe, expect, it } from "vitest";
import { buildFiscalProfile, fiscalSystemPrompt } from "@/lib/fiscal-advisor";
import { concernsTrades, hostAllowed, isArticleUrl, parseNews } from "@/lib/trade-news";

describe("profil fiscal du conseiller", () => {
  const p = buildFiscalProfile({ year: 2026, company: { tax_regime: "micro_bnc", tva_regime: "franchise", acre: true, urssaf_rate: 12.3, trades: "maçonnerie" },
    invoices: [{ total_ht: 1000, issue_date: "2026-02-01", status: "Payée" }, { total_ht: 500, issue_date: "2026-03-01", status: "Annulée" }, { total_ht: 700, issue_date: "2025-12-31", status: "Payée" }, { total_ht: 200, issue_date: null }],
    expenses: [{ amount_ht: 300, category: "materiel", spent_on: "2026-02-10" }, { amount_ht: 50, category: "materiel", spent_on: "2026-04-01" }, { amount_ht: 99, category: "autre", spent_on: "2025-01-01" }] });
  it("n'agrège que l'année en cours et ignore les factures annulées", () => {
    expect(p.ca_ht_facture_annee).toBe(1000); expect(p.charges_ht_saisies_annee).toBe(350); expect(p.resultat_indicatif_ht).toBe(650); expect(p.charges_par_categorie).toEqual({ materiel: 350 }); expect(p.nb_factures_annee).toBe(1);
  });
  it("ne transmet ni nom ni coordonnées à l'IA", () => {
    const prompt = fiscalSystemPrompt(p, "2026-11-18");
    expect(prompt).toContain("maçonnerie"); expect(Object.keys(p)).not.toContain("name"); expect(Object.keys(p)).not.toContain("siret"); expect(Object.keys(p)).not.toContain("iban");
  });
});

describe("journal d'actualités", () => {
  const ok = "### Nouveau barème\nCatégorie: Fiscal & social | Métiers: tous | Date: 2026-11-17 | Source: URSSAF\nURL: https://www.urssaf.fr/accueil/actualites/bareme.html\nRésumé: Le barème change. Les artisans sont concernés.\n\n";
  it("garde les blocs valides et rejette liens, dates et catégories douteux", () => {
    const bad = "### Faux lien\nCatégorie: Réglementation | Métiers: tous | Date: 2026-11-17 | Source: X\nURL: https://exemple-inconnu.com/a\nRésumé: Texte.\n\n### Futur\nCatégorie: Réglementation | Métiers: tous | Date: 2027-01-01 | Source: X\nURL: https://www.legifrance.gouv.fr/a\nRésumé: Texte.\n\n### Mauvaise catégorie\nCatégorie: Sport | Métiers: tous | Date: 2026-11-17 | Source: X\nURL: https://www.legifrance.gouv.fr/b\nRésumé: Texte.\n\n### Doublon\nCatégorie: Fiscal & social | Métiers: tous | Date: 2026-11-17 | Source: URSSAF\nURL: https://www.urssaf.fr/accueil/actualites/bareme.html\nRésumé: Autre.\n";
    const r = parseNews(ok + bad, "2026-11-18");
    expect(r.map((i) => i.title)).toEqual(["Nouveau barème"]); expect(r[0]?.trades).toEqual(["tous"]); expect(r[0]?.published_on).toBe("2026-11-17");
  });
  it("filtre selon les métiers choisis", () => {
    expect(concernsTrades({ trades: ["tous"] }, ["menuiserie"])).toBe(true);
    expect(concernsTrades({ trades: ["plomberie_chauffage"] }, ["menuiserie"])).toBe(false);
    expect(concernsTrades({ trades: ["menuiserie"] }, ["menuiserie"])).toBe(true);
    expect(concernsTrades({ trades: ["menuiserie"] }, [])).toBe(true);
  });
  it("refuse les pages d'accueil et de rubrique, garde les articles", () => {
    expect(isArticleUrl("https://www.ants.gouv.fr/actualites/")).toBe(false); expect(isArticleUrl("https://www.journalauto.com/")).toBe(false); expect(isArticleUrl("https://www.largus.fr/actualite-automobile")).toBe(false);
    expect(isArticleUrl("https://www.journalauto.com/1234567-vo-ce-qui-change-pour-les-negociants.html")).toBe(true); expect(isArticleUrl("https://www.ants.gouv.fr/actualites/siv-nouvelle-habilitation-des-professionnels/")).toBe(true);
  });
  it("n'accepte que https et les sites autorisés", () => {
    expect(hostAllowed("http://www.urssaf.fr/a")).toBe(false); expect(hostAllowed("https://urssaf.fr.evil.com/a")).toBe(false); expect(hostAllowed("https://www.largus.fr/x")).toBe(true);
  });
});
