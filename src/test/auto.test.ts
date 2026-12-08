import { describe, expect, it } from "vitest";
import {
  autoProfile,
  autoStats,
  complianceAlerts,
  daysInStock,
  vatOnMargin,
  DEFAULT_AUTO_SETTINGS,
  type AutoRow,
} from "@/lib/auto";
import { cleanAuto } from "@/lib/auto-persist";

/** Véhicules du classeur « LENK OS ERP — Négoce Automobile & VO » (marges calculées comme la base). */
const car = (o: Partial<AutoRow> & { id: string }): AutoRow => {
  const purchase = Number(o.purchase_price ?? 0),
    work = Number(o.workshop_costs ?? 0),
    sale = o.sale_price === undefined ? null : Number(o.sale_price);
  return {
    entry_kind: "Achat VO",
    supplier_identity: "Vendeur (CNI 123)",
    vin: "VF1RJA00568912345",
    asking_price: 15000,
    ...o,
    cost_price: purchase + work,
    gross_margin: sale === null ? null : sale - purchase,
    net_margin: sale === null ? null : sale - purchase - work,
  };
};
const vehicles: AutoRow[] = [
  car({
    id: "1",
    ref: "VO-2026-001",
    entry_date: "2026-09-02",
    make: "Renault",
    purchase_price: 9800,
    workshop_costs: 450,
    sale_price: 12400,
    sale_date: "2026-10-05",
    status: "Vendu / Livré",
  }),
  car({
    id: "2",
    ref: "VO-2026-002",
    entry_date: "2026-09-15",
    make: "Peugeot",
    purchase_price: 11200,
    workshop_costs: 380,
    sale_price: 13900,
    sale_date: "2026-10-22",
    status: "Vendu / Livré",
  }),
  car({
    id: "3",
    ref: "VO-2026-003",
    entry_date: "2026-10-01",
    make: "Volkswagen",
    purchase_price: 10500,
    workshop_costs: 620,
    sale_price: 13200,
    sale_date: "2026-11-04",
    status: "Vendu / Livré",
  }),
  car({
    id: "5",
    ref: "VO-2026-005",
    entry_date: "2026-10-18",
    make: "Toyota",
    purchase_price: 13400,
    workshop_costs: 0,
    status: "En stock - Dispo",
  }),
];
const sales: AutoRow[] = [
  { id: "s1", status: "Payée", op_type: "Vente VO", siv_fee: 90 },
  { id: "s2", status: "Payée", op_type: "Vente VO", siv_fee: 90 },
  { id: "s3", status: "Payée", op_type: "Vente VO", siv_fee: 90 },
];

describe("calculs du négoce VO", () => {
  it("marge nette de la Clio V identique au classeur (2 150 €)", () => {
    expect(vehicles[0]!.net_margin).toBe(2150);
    expect(vehicles[0]!.cost_price).toBe(10250);
  });
  it("TVA sur la marge = marge ÷ 1,2 × 20 %, jamais négative", () => {
    expect(vatOnMargin(2600)).toBe(433.33);
    expect(vatOnMargin(-500)).toBe(0);
  });
  it("tableau de bord : CA, frais SIV, marges, stock, Urssaf 12,30 %", () => {
    const st = autoStats(vehicles, sales, DEFAULT_AUTO_SETTINGS);
    expect(st.revenueVehicles).toBe(39500);
    expect(st.sivFees).toBe(270);
    expect(st.revenue).toBe(39770);
    expect(st.netMargin).toBe(2150 + 2320 + 2080);
    expect(st.stockValue).toBe(13400);
    expect(st.urssaf).toBe(Math.round(39770 * 0.123 * 100) / 100);
    expect(st.sold).toBe(3);
    expect(st.avgDaysToSell).toBe(Math.round((33 + 37 + 34) / 3));
  });
  it("jours en parc", () => {
    expect(daysInStock("2026-09-02", "2026-10-05")).toBe(33);
  });
});

describe("contrôle & conformité", () => {
  const today = new Date("2026-12-31T12:00:00Z");
  it("signale le stock immobilisé au-delà de 60 jours et la DA en retard", () => {
    const a = complianceAlerts(
      vehicles,
      [
        {
          id: "d",
          vehicle_id: "5",
          kind: "Déclaration d'achat (DA)",
          status: "À faire",
          due_on: "2026-11-02",
        },
      ],
      [],
      DEFAULT_AUTO_SETTINGS,
      today,
    );
    expect(a.some((x) => x.ref === "VO-2026-005" && x.message.includes("Immobilisé"))).toBe(true);
    expect(a.some((x) => x.level === "danger" && x.message.includes("en retard"))).toBe(true);
  });
  it("signale un vendeur non identifié et des espèces au-dessus du plafond", () => {
    const a = complianceAlerts(
      [
        car({
          id: "9",
          ref: "VO-2026-009",
          entry_date: "2026-12-20",
          purchase_price: 5000,
          supplier_identity: "",
          status: "En stock - Dispo",
        }),
      ],
      [],
      [{ id: "x", ref: "FAC-2026-009", cash_amount: 1500 }],
      DEFAULT_AUTO_SETTINGS,
      today,
    );
    expect(a.filter((x) => x.level === "danger")).toHaveLength(2);
  });
  it("exige un contrôle technique de moins de 6 mois pour un véhicule de plus de 4 ans", () => {
    const a = complianceAlerts(
      [
        car({
          id: "7",
          ref: "VO-2026-007",
          entry_date: "2026-12-01",
          first_registration: "2019-03-01",
          ct_date: "2026-01-10",
          status: "En stock - Dispo",
        }),
      ],
      [],
      [],
      DEFAULT_AUTO_SETTINGS,
      today,
    );
    expect(a.some((x) => x.message.includes("Contrôle technique"))).toBe(true);
  });
});

describe("saisie", () => {
  it("met l'immatriculation et le VIN en majuscules et refuse un VIN invalide", () => {
    const v = cleanAuto("auto_vehicles", {
      entry_kind: "Achat VO",
      entry_date: "2026-09-02",
      make: "Renault",
      model: "Clio V",
      purchase_price: "9 800",
      status: "En stock - Dispo",
      plate: "fj-842-ek",
      vin: "vf1rja00568912345",
    });
    expect(v.plate).toBe("FJ-842-EK");
    expect(v.vin).toBe("VF1RJA00568912345");
    expect(v.purchase_price).toBe(9800);
    expect(() =>
      cleanAuto("auto_vehicles", {
        entry_kind: "Achat VO",
        entry_date: "2026-09-02",
        make: "Renault",
        model: "Clio",
        purchase_price: 1,
        status: "En stock - Dispo",
        vin: "VF1RJA0056891234O",
      }),
    ).toThrow(/VIN/);
  });
  it("libellé du menu selon l'activité", () => {
    expect(autoProfile(["tous"]).label).toBe("Négoce automobile & VO");
    expect(autoProfile(["depot_vente"]).label).toBe("Dépôt-vente automobile");
    expect(autoProfile(["tous"]).hidden).toEqual([]);
    const vo = autoProfile(["negoce_vo"]).hidden;
    expect(vo).toEqual(expect.arrayContaining(["/depot-vente", "/gestion-parc", "/mandats"]));
    expect(vo).not.toContain("/livre-police");
    const dv = autoProfile(["depot_vente"]).hidden;
    expect(dv).toContain("/registre-achats");
    expect(dv).not.toContain("/depot-vente");
    expect(autoProfile(["negoce_vo", "depot_vente"]).hidden).not.toContain("/registre-achats");
    const prep = autoProfile(["preparation"]).hidden;
    expect(prep).toEqual(expect.arrayContaining(["/livre-police", "/ventes", "/demarches-siv"]));
    expect(autoProfile(["gestion_parc"]).hidden).not.toContain("/gestion-parc");
  });
});

describe("dictée d'un véhicule", () => {
  it("garde les listes fermées, met l'immatriculation en forme et n'invente rien", async () => {
    const { cleanVehicleDraft } = await import("@/lib/auto-voice");
    const d = cleanVehicleDraft({
      entry_kind: "Reprise VO",
      plate: "gk 119 tz",
      vin: "vf3uh9hp0lj543210",
      make: "Peugeot",
      model: "208 II",
      energy: "Vapeur",
      mileage: 46500,
      purchase_price: 11200,
      asking_price: 0,
      first_registration: "2021",
    });
    expect(d["entry_kind"]).toBe("Reprise VO");
    expect(d["plate"]).toBe("GK-119-TZ");
    expect(d["vin"]).toBe("VF3UH9HP0LJ543210");
    expect(d["energy"]).toBe("");
    expect(d["mileage"]).toBe(46500);
    expect(d["asking_price"]).toBeNull();
    expect(d["first_registration"]).toBeNull();
  });
});

describe("nouveaux onglets", () => {
  it("commission de dépôt-vente et prix plancher", async () => {
    const { feeAmount, consignmentFloor } = await import("@/lib/auto");
    expect(feeAmount("Forfait", 700, 9000)).toBe(700);
    expect(feeAmount("Pourcentage", 8, 9000)).toBe(720);
    expect(
      consignmentFloor({
        id: "c",
        net_price: 9000,
        commission_mode: "Pourcentage",
        commission_value: 8,
        fees: 150,
      }),
    ).toBe(9870);
  });
  it("rapproche un prospect des véhicules en stock", async () => {
    const { matchLead } = await import("@/lib/auto");
    const stock: AutoRow[] = [
      {
        id: "1",
        ref: "VO-1",
        make: "Peugeot",
        model: "208 II",
        status: "En stock - Dispo",
        asking_price: 14400,
        mileage: 46500,
        first_registration: "2021-02-10",
      },
      {
        id: "2",
        ref: "VO-2",
        make: "Peugeot",
        model: "3008 II",
        status: "En stock - Dispo",
        asking_price: 19800,
        mileage: 74000,
        first_registration: "2021-01-18",
      },
      {
        id: "3",
        ref: "VO-3",
        make: "Peugeot",
        model: "208 II",
        status: "Vendu / Livré",
        asking_price: 13000,
        mileage: 30000,
      },
    ];
    expect(
      matchLead(
        { id: "l", wanted_make: "Peugeot", budget_max: 15000, max_mileage: 60000, min_year: 2020 },
        stock,
      ).map((v) => v.ref),
    ).toEqual(["VO-1"]);
  });
  it("signale les échéances de gestion de parc", async () => {
    const { fleetDue } = await import("@/lib/auto");
    expect(
      fleetDue(
        {
          id: "f",
          next_ct_on: "2026-12-10",
          next_service_on: "2026-11-01",
          insurance_ends_on: "2027-06-01",
        },
        30,
        new Date("2026-11-24T12:00:00Z"),
      ),
    ).toEqual(["entretien (dépassé)", "contrôle technique"]);
  });
  it("prépare la fiche SIV et signale ce qui manque", async () => {
    const { sivSheet } = await import("@/lib/auto");
    const v: AutoRow = {
      id: "v",
      ref: "VO-2026-001",
      plate: "FJ-842-EK",
      vin: "VF1RJA00568912345",
      make: "Renault",
      model: "Clio V",
      entry_date: "2026-09-02",
      supplier_id: "p",
    };
    const sheet = sivSheet(
      { id: "d", kind: "Déclaration d'achat (DA)", due_on: "2026-09-17" },
      v,
      [{ id: "p", name: "Martin Thomas", id_document: "CNI EXEMPLE" }],
      "Auto Négoce",
    );
    expect(sheet.missing).toEqual([]);
    expect(sheet.payload["vendeur"]).toBe("Martin Thomas");
    expect(sheet.payload["acquereur"]).toBe("Auto Négoce");
    const cession = sivSheet(
      { id: "d2", kind: "Changement de titulaire (carte grise)" },
      v,
      [],
      "Auto Négoce",
    );
    expect(cession.missing).toEqual(["Date de vente", "Nouveau titulaire"]);
  });
  it("génère le bon de commande et la facture en PDF", async () => {
    const { buildAutoSalePdf } = await import("@/lib/auto-pdf");
    const company = {
      id: "c",
      name: "Auto Négoce Prestige",
      siret: "12345678900012",
      address: "15 avenue de l'Automobile, Orléans",
      email: "a@b.fr",
      phone: "",
      tva_regime: "reel",
    } as never;
    const sale: AutoRow = {
      id: "s",
      ref: "FAC-2026-001",
      sold_on: "2026-10-05",
      vehicle_price: 12400,
      siv_fee: 90,
      total_ttc: 12490,
      deposit: 1000,
      warranty: "Garantie Légale 3 mois (M/B)",
      status: "Payée",
      buyer_name: "Laurent Michel",
    };
    for (const kind of ["commande", "facture"] as const) {
      const bytes = await buildAutoSalePdf({
        kind,
        company,
        sale,
        vehicle: {
          id: "v",
          make: "Renault",
          model: "Clio V",
          plate: "FJ-842-EK",
          vin: "VF1RJA00568912345",
          mileage: 58000,
        },
      });
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    }
  });
});
