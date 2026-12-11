import { describe, expect, it } from "vitest";
import {
  artProfile,
  burnDiagnosis,
  DEFAULT_ART_SETTINGS,
  goalSentence,
  milestoneState,
  monthPoint,
  nowActions,
  pour,
  prevMonthKey,
  totalRate,
  type ArtRow,
  type ProductOverview,
} from "@/lib/artisan";
import { cleanArt, friendlyArtError } from "@/lib/artisan-persist";
import { buildArtInvoicePdf, orderLines } from "@/lib/artisan-pdf";

const row = (x: Record<string, unknown>) => ({ id: "x", ...x }) as ArtRow;

describe("calculateur de coulée", () => {
  it("cire + parfum = poids total, avec la marge de perte arrondie au gramme supérieur", () => {
    const r = pour({
      waterMl: 130,
      density: 0.9,
      fragrancePct: 10,
      dyePct: 0,
      units: 3,
      lossPct: 0,
    });
    expect(r.totalPerUnit).toBe(117);
    expect(r.waxPerUnit + r.fragrancePerUnit).toBeCloseTo(117, 1);
    expect(r.fragrancePerUnit).toBeCloseTo(r.waxPerUnit * 0.1, 2);
    expect(r.waxToWeigh).toBe(Math.ceil((117 / 1.1) * 3));
    const loss = pour({
      waterMl: 130,
      density: 0.9,
      fragrancePct: 10,
      dyePct: 0,
      units: 3,
      lossPct: 5,
    });
    expect(loss.waxToWeigh).toBeGreaterThan(r.waxToWeigh);
  });
  it("ne renvoie jamais de valeur négative", () => {
    const r = pour({
      waterMl: -5,
      density: 0.9,
      fragrancePct: -1,
      dyePct: 0,
      units: -2,
      lossPct: 0,
    });
    expect(r.waxToWeigh).toBe(0);
    expect(r.fragranceToWeigh).toBe(0);
  });
});

describe("tests de combustion", () => {
  it("diagnostique une mèche trop grosse, trop petite ou adaptée", () => {
    expect(
      burnDiagnosis(row({ hours: 2, flame_cm: 4, diameter_cm: 7, melt_pool_cm: 7 })).text,
    ).toMatch(/trop grosse/);
    expect(burnDiagnosis(row({ hours: 2, mushrooming: true })).tone).toBe("danger");
    expect(
      burnDiagnosis(row({ hours: 2.5, flame_cm: 2, diameter_cm: 8, melt_pool_cm: 6 })).text,
    ).toMatch(/trop petite/);
    expect(
      burnDiagnosis(row({ hours: 3, flame_cm: 2, diameter_cm: 7, melt_pool_cm: 6.8, scent_hot: 4 }))
        .tone,
    ).toBe("success");
    expect(
      burnDiagnosis(row({ hours: 3, flame_cm: 2, diameter_cm: 7, melt_pool_cm: 6.8, scent_hot: 1 }))
        .text,
    ).toMatch(/odeur allumée faible/);
    expect(burnDiagnosis(row({})).tone).toBe("info");
  });
});

describe("micro-entreprise", () => {
  it("additionne cotisations, formation, chambre des métiers et versement libératoire", () => {
    expect(totalRate(DEFAULT_ART_SETTINGS)).toBeCloseTo(0.1297, 4);
    expect(totalRate({ ...DEFAULT_ART_SETTINGS, acre: true })).toBeCloseTo(0.0997, 4);
    expect(totalRate({ ...DEFAULT_ART_SETTINGS, vl: true })).toBeCloseTo(0.1397, 4);
  });
});

describe("mon mois", () => {
  it("calcule le résultat net et le panier moyen d'un mois", () => {
    const m = monthPoint(
      [{ month: "2027-01-01", revenue: 117, orders: 3, units: 3, expenses: 20, urssaf_due: 15.17 }],
      "2027-01-01",
    );
    expect(m.basket).toBe(39);
    expect(m.net).toBe(81.83);
    expect(monthPoint([], "2027-02-01").net).toBe(0);
    expect(prevMonthKey("2027-01-01")).toBe("2026-12-01");
  });
  it("dit ce qu'il manque pour l'objectif", () => {
    const t = goalSentence(-371.69, 300, 29, new Date(2026, 11, 8));
    expect(t).toMatch(/Il te manque 672 €/);
    expect(t).toMatch(/environ 24 exemplaire/);
    expect(t).toMatch(/23 jour/);
    expect(goalSentence(320, 300, 29)).toMatch(/Objectif atteint/);
    expect(goalSentence(0, 0, 29)).toMatch(/Paramètres/);
  });
  it("liste les actions à faire", () => {
    const products = [
      {
        id: "p",
        ref: "RR",
        name: "Rideau rouge",
        launch_stock: 6,
        available: 1,
        on_sale: true,
        missing_prices: 2,
      } as unknown as ProductOverview,
    ];
    const a = nowActions({
      settings: DEFAULT_ART_SETTINGS,
      hasSiret: false,
      hasAddress: true,
      orders: [
        row({
          ref: "CMD-2026-001",
          payment_status: "En attente",
          status: "À préparer",
          total_ttc: 39,
        }),
      ],
      products,
      materials: [row({ name: "Mèches", low: true })],
      posts: [],
      followers: [],
      tasks: [row({ title: "Souscrire l'assurance RC pro", priority: "Haute", status: "À faire" })],
      reservations: [row({ status: "Nouvelle" })],
      quotes: [],
      urssaf: [],
      today: new Date("2026-12-08T09:00:00Z"),
    });
    expect(a).toContain("Relancer le paiement de la commande CMD-2026-001 (39,00 €)");
    expect(a).toContain("Fabriquer 5 Rideau rouge pour retrouver le stock prévu");
    expect(a).toContain("Racheter : Mèches");
    expect(a.some((x) => x.includes("SIRET"))).toBe(true);
    expect(a.some((x) => x.includes("2 prix d'achat"))).toBe(true);
    expect(a.some((x) => x.startsWith("Priorité haute : Souscrire"))).toBe(true);
    expect(a.some((x) => x.includes("réservation(s) du site"))).toBe(true);
  });
  it("suit les points d'étape", () => {
    const m = row({ due_on: "2027-02-11", target_units: 3 });
    expect(milestoneState(m, 1, new Date("2027-01-15")).label).toBe("À venir");
    expect(milestoneState(m, 1, new Date("2027-02-12")).label).toBe("Pas atteint");
    expect(milestoneState(m, 3, new Date("2027-02-12")).label).toBe("Atteint");
  });
});

describe("saisie", () => {
  it("nettoie les valeurs et refuse les erreurs", () => {
    const v = cleanArt("art_products", {
      ref: "rr x",
      name: "Rideau rouge",
      kind: "Coffret",
      slug: "Rideau Rouge é!",
      price_ttc: "39,00",
      on_sale: "on",
    });
    expect(v).toMatchObject({ ref: "RR-X", slug: "rideau-rouge-e", price_ttc: 39, on_sale: true });
    expect(() =>
      cleanArt("art_batches", {
        made_on: "2026-12-08",
        product_id: "p",
        units: "2",
        scent_hot: "7",
      }),
    ).toThrow(/1 à 5/);
    expect(() =>
      cleanArt("art_customers", { first_name: "A", email: "pas-un-mail", status: "Cliente" }),
    ).toThrow(/E-mail/);
    expect(() =>
      cleanArt("art_expenses", {
        spent_on: "2026-12-08",
        supplier: "X",
        category: "Autre",
        amount_ttc: "-3",
      }),
    ).toThrow(/négative/);
    expect(
      cleanArt("art_posts", {
        planned_on: "2027-01-11",
        planned_at: "20:30:00",
        network: "Instagram",
        hook: "Ouverture",
        status: "Idée",
      })["planned_at"],
    ).toBe("20:30");
  });
  it("traduit les erreurs de la base", () => {
    expect(friendlyArtError({ code: "23505", message: "art_customers_email_idx" })).toMatch(
      /e-mail/,
    );
    expect(
      friendlyArtError({
        message: "La facture FAC-2026-001 est émise : la commande ne peut pas être supprimée.",
      }),
    ).toMatch(/émise/);
    expect(friendlyArtError({ message: "internal" })).toBe("Enregistrement impossible.");
  });
});

describe("menu selon les métiers", () => {
  it("n'affiche les tests de combustion qu'aux bougies", () => {
    expect(artProfile(["bijoux"]).hidden).toContain("/tests-qualite");
    expect(artProfile(["bougies"]).hidden).not.toContain("/tests-qualite");
    expect(artProfile(["savons_cosmetiques"]).hidden).not.toContain("/etiquettes-clp");
    expect(artProfile(null).hidden).toEqual([]);
  });
});

describe("facture PDF", () => {
  it("produit un PDF pour une commande payée et refuse une commande non payée", async () => {
    const bytes = await buildArtInvoicePdf({
      company: { name: "Petit théâtre de cire", siret: "", address: "" },
      order: row({
        ref: "CMD-2027-001",
        invoice_number: "FAC-2027-001",
        ordered_on: "2027-01-11",
        paid_on: "2027-01-12",
        quantity: 1,
        unit_price: 39,
        discount: 0,
        shipping_billed: 5.99,
        total_ttc: 44.99,
      }),
      product: row({ name: "Rideau rouge" }),
      customer: row({ first_name: "Camille", last_name: "Exemple", city: "69001 Lyon" }),
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    await expect(
      buildArtInvoicePdf({ company: { name: "X" }, order: row({ ref: "CMD" }) }),
    ).rejects.toThrow(/pas encore payée/);
  });
});

describe("commande à plusieurs lignes", () => {
  it("lit les lignes en plus (accessoires) et ignore les valeurs abîmées", () => {
    expect(
      orderLines(
        row({
          lines: [
            { product_id: "p1", label: "Brûle-parfum", quantity: 1, unit_price: 14 },
            { label: "Éteignoir", quantity: "2", unit_price: "9" },
            null,
            { label: "Bizarre", quantity: -3, unit_price: "abc" },
          ],
        }),
      ),
    ).toEqual([
      { product_id: "p1", label: "Brûle-parfum", quantity: 1, unit_price: 14 },
      { product_id: null, label: "Éteignoir", quantity: 2, unit_price: 9 },
      { product_id: null, label: "Bizarre", quantity: 0, unit_price: 0 },
    ]);
    expect(orderLines(row({}))).toEqual([]);
  });
  it("la facture d'une commande avec accessoires se construit", async () => {
    const bytes = await buildArtInvoicePdf({
      company: { name: "Petit théâtre de cire" },
      order: row({
        ref: "CMD-2026-001",
        invoice_number: "FAC-2026-001",
        paid_on: "2026-12-11",
        quantity: 1,
        unit_price: 39,
        discount: 0,
        shipping_billed: 5.99,
        lines: [
          { label: "Brûle-parfum", quantity: 1, unit_price: 14 },
          { label: "Éteignoir", quantity: 1, unit_price: 9 },
          { label: "Coupelle", quantity: 1, unit_price: 7 },
          { label: "Duo de fondants", quantity: 1, unit_price: 7 },
        ],
        total_ttc: 81.99,
      }),
      product: row({ name: "Hammam blanc" }),
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
  });
});

describe("ajouts du classeur", () => {
  it("calculateur fondants : parfum = poids visé × taux, cire = le reste", async () => {
    const { pourByWeight } = await import("@/lib/artisan");
    const r = pourByWeight({ targetG: 25, fragrancePct: 10, dyePct: 0, units: 6, lossPct: 0 });
    expect(r.waxPerUnit).toBe(22.5);
    expect(r.fragrancePerUnit).toBe(2.5);
    expect(r.waxToWeigh).toBe(135);
  });
  it("étiquette CLP : pictogramme, Contient, UFI et consignes selon la fiche", async () => {
    const { labelText, sdsNeedsUfi, DEFAULT_ART_SETTINGS } = await import("@/lib/artisan");
    const st = {
      ...DEFAULT_ART_SETTINGS,
      trade_name: "Petit théâtre de cire",
      maker_name: "Carla LOZIER",
    };
    const health = row({
      code: "YUZU-10",
      pictograms: "GHS07",
      signal_word: "Attention",
      contains: "LINALOL",
      hazard_statements: "H317 - Peut provoquer une allergie cutanée.",
      euh208: "Aucune",
    });
    const env = row({
      code: "ROSE-DAMOUR-10",
      pictograms: "Aucun",
      signal_word: "Aucune",
      hazard_statements: "H412 - Nocif…",
      euh208: "EUH208 - Contient LINALOL.",
    });
    const t1 = labelText(row({ piece: "Bougie Zeste", piece_kind: "Bougie" }), health, st);
    expect(t1).toMatch(/Pictogramme\(s\) : GHS07/);
    expect(t1).toMatch(/Contient : LINALOL/);
    expect(t1).toMatch(/UFI : \(code à obtenir\)/);
    expect(t1).toMatch(/Éteindre avec un éteignoir/);
    expect(t1).toMatch(/Petit théâtre de cire · Carla LOZIER · \(adresse\)/);
    const t2 = labelText(
      row({ piece: "Fondant", piece_kind: "Fondant", lot: "LOT-2027-001" }),
      env,
      st,
    );
    expect(t2).not.toMatch(/Pictogramme|UFI|Aucun/);
    expect(t2).toMatch(/EUH208/);
    expect(t2).toMatch(/brûle-parfum/);
    expect(t2).toMatch(/Lot : LOT-2027-001/);
    expect(sdsNeedsUfi(health)).toBe(true);
    expect(sdsNeedsUfi(env)).toBe(false);
  });
});
