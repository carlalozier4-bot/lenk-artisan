import { describe, expect, it } from "vitest";
import {
  bookingRef,
  findOverbookings,
  loyaltyOf,
  nightlyPrices,
  nightsBetween,
  occupancyKpis,
  planningGrid,
  quoteStay,
  seasonFor,
  touristTax,
  touristTaxReturn,
  type Season,
  type TaxSettings,
} from "@/lib/hotel-pricing";

const unit = { id: "u1", base_rate: 95, cleaning_fee: 50, capacity: 4, min_nights: 1 };
const seasons: Season[] = [
  {
    id: "basse",
    name: "Basse saison",
    starts_on: "2026-01-01",
    ends_on: "2026-12-31",
    priority: 1,
  },
  {
    id: "haute",
    name: "Haute saison",
    starts_on: "2026-07-01",
    ends_on: "2026-08-31",
    priority: 2,
    min_nights: 3,
  },
  { id: "fetes", name: "Fêtes", starts_on: "2026-08-14", ends_on: "2026-08-16", priority: 3 },
];
const rates = [
  { unit_id: "u1", season_id: "basse", nightly_rate: 95 },
  { unit_id: "u1", season_id: "haute", nightly_rate: 140 },
  { unit_id: "u1", season_id: "fetes", nightly_rate: 180 },
];
const pct: TaxSettings = {
  tourist_tax_mode: "pourcentage",
  tourist_tax_rate: 0.05,
  tourist_tax_flat: 0,
  tourist_tax_cap: null,
  tourist_tax_additional_rate: 0,
};

describe("Saisons et prix par nuit", () => {
  it("prend la saison de plus haute priorité", () => {
    expect(seasonFor("2026-08-15", seasons)?.name).toBe("Fêtes");
    expect(seasonFor("2026-07-10", seasons)?.name).toBe("Haute saison");
    expect(seasonFor("2026-03-10", seasons)?.name).toBe("Basse saison");
    expect(seasonFor("2027-03-10", seasons)).toBeNull();
  });
  it("calcule chaque nuit d'un séjour à cheval sur deux saisons", () => {
    const n = nightlyPrices(unit, "2026-08-13", "2026-08-18", seasons, rates);
    expect(n.map((x) => x.rate)).toEqual([140, 180, 180, 180, 140]);
  });
  it("applique le prix de base hors saison et le prix imposé", () => {
    expect(
      nightlyPrices(unit, "2027-02-01", "2027-02-03", seasons, rates).map((x) => x.rate),
    ).toEqual([95, 95]);
    expect(
      nightlyPrices(unit, "2026-08-13", "2026-08-15", seasons, rates, 120).map((x) => x.rate),
    ).toEqual([120, 120]);
  });
  it("refuse un départ avant l'arrivée", () => {
    expect(() => nightlyPrices(unit, "2026-08-13", "2026-08-13", seasons, rates)).toThrow();
    expect(nightsBetween("2026-03-28", "2026-03-30")).toBe(2); // passage à l'heure d'été
  });
});

describe("Taxe de séjour", () => {
  const nights = [
    { date: "2026-08-15", rate: 140, season: null },
    { date: "2026-08-16", rate: 140, season: null },
  ];
  it("pourcentage : 5 % du prix par personne, mineurs exonérés mais comptés dans la division", () => {
    // 140 / 4 occupants = 35 € → 1,75 € par adulte et par nuit × 2 adultes × 2 nuits = 7 €
    expect(touristTax(pct, nights, 2, 2)).toBe(7);
  });
  it("pourcentage : plafonné, puis taxe additionnelle de 10 %", () => {
    expect(
      touristTax({ ...pct, tourist_tax_cap: 1.5, tourist_tax_additional_rate: 0.1 }, nights, 2, 2),
    ).toBe(6.6);
  });
  it("tarif fixe par personne majeure et par nuit", () => {
    expect(
      touristTax(
        {
          ...pct,
          tourist_tax_mode: "par_personne",
          tourist_tax_flat: 1.5,
          tourist_tax_additional_rate: 0.1,
        },
        nights,
        2,
        1,
      ),
    ).toBe(6.6);
  });
  it("aucune taxe sans adulte", () => expect(touristTax(pct, nights, 0, 2)).toBe(0));
});

describe("Devis d'un séjour (règles du classeur)", () => {
  it("reproduit la réservation RES-20260815-001 du classeur (Airbnb, 3 nuits à 140 €)", () => {
    const q = quoteStay({
      unit,
      arrival: "2026-08-15",
      departure: "2026-08-18",
      adults: 1,
      children: 0,
      seasons: [],
      rates: [],
      rateOverride: 140,
      channel: { commission_rate: 0.15 },
      tax: pct,
    });
    expect(q.nights_amount).toBe(420);
    expect(q.tourist_tax).toBe(21); // 5 % de 420 pour une personne
    expect(q.commission).toBe(70.5); // 15 % de (420 + 50)
    expect(q.total_ttc).toBe(491);
    expect(q.net_amount).toBe(399.5);
  });
  it("aucune commission en direct, extras ajoutés", () => {
    const q = quoteStay({
      unit,
      arrival: "2026-03-02",
      departure: "2026-03-04",
      adults: 2,
      children: 0,
      seasons,
      rates,
      channel: { commission_rate: 0 },
      tax: pct,
      extras: [{ quantity: 4, unit_price: 12.5 }],
    });
    expect(q.commission).toBe(0);
    expect(q.extras_amount).toBe(50);
    expect(q.total_ttc).toBe(190 + 50 + 50 + q.tourist_tax);
  });
  it("signale la capacité dépassée et le séjour minimum de la saison", () => {
    const q = quoteStay({
      unit,
      arrival: "2026-07-10",
      departure: "2026-07-12",
      adults: 5,
      children: 0,
      seasons,
      rates,
      tax: pct,
    });
    expect(q.warnings).toHaveLength(2);
  });
  it("refuse un séjour sans voyageur", () =>
    expect(() =>
      quoteStay({
        unit,
        arrival: "2026-07-10",
        departure: "2026-07-12",
        adults: 0,
        children: 0,
        seasons,
        rates,
        tax: pct,
      }),
    ).toThrow());
});

describe("Planning, surbooking et indicateurs", () => {
  const b = (
    id: string,
    unit_id: string,
    arrival: string,
    departure: string,
    status = "Confirmée",
    nights_amount = 0,
  ) => ({
    id,
    unit_id,
    arrival,
    departure,
    status,
    nights_amount,
    total_ttc: nights_amount,
    payment_status: "En attente",
  });
  it("un départ le jour d'une arrivée n'est pas un surbooking", () => {
    expect(
      findOverbookings([
        b("a", "u1", "2026-08-15", "2026-08-18"),
        b("b", "u1", "2026-08-18", "2026-08-20"),
      ]),
    ).toHaveLength(0);
    expect(
      findOverbookings([
        b("a", "u1", "2026-08-15", "2026-08-18"),
        b("b", "u1", "2026-08-17", "2026-08-20"),
      ]),
    ).toHaveLength(1);
    expect(
      findOverbookings([
        b("a", "u1", "2026-08-15", "2026-08-18"),
        b("b", "u1", "2026-08-17", "2026-08-20", "Annulée"),
      ]),
    ).toHaveLength(0);
  });
  it("taux d'occupation, ADR et RevPAR proratisés sur la période", () => {
    const k = occupancyKpis(
      [
        b("a", "u1", "2026-07-30", "2026-08-03", "Confirmée", 400),
        b("b", "u2", "2026-08-10", "2026-08-12", "Terminée", 300),
      ],
      2,
      "2026-08-01",
      "2026-09-01",
    );
    expect(k.sold_nights).toBe(4); // 2 nuits d'août + 2 nuits
    expect(k.available_nights).toBe(62);
    expect(k.room_revenue).toBe(500);
    expect(k.adr).toBe(125);
    expect(k.revpar).toBe(8.06);
  });
  it("grille mensuelle avec collision repérée", () => {
    const g = planningGrid(
      ["u1"],
      [b("a", "u1", "2026-08-01", "2026-08-03"), b("b", "u1", "2026-08-02", "2026-08-04")],
      2026,
      8,
    );
    expect(g.days).toHaveLength(31);
    expect(g.rows["u1"]?.[1]?.conflict).toBe(true);
    expect(g.rows["u1"]?.[0]?.arrival).toBe(true);
    expect(g.occupiedPerDay.slice(0, 4)).toEqual([1, 1, 1, 0]);
  });
  it("bordereau trimestriel : sépare la taxe perçue en direct et par les plateformes", () => {
    const r = touristTaxReturn(
      [
        { ...b("a", "u1", "2026-08-01", "2026-08-03"), tourist_tax: 10 },
        {
          ...b("b", "u1", "2026-09-30", "2026-10-02"),
          tourist_tax: 8,
          tourist_tax_collected_by_channel: true,
        },
      ],
      2026,
    );
    expect(r[2]).toMatchObject({ nights: 3, collected_direct: 10, collected_by_channel: 4 });
    expect(r[3]?.collected_by_channel).toBe(4);
  });
  it("numérote les réservations comme le classeur", () => {
    expect(bookingRef("2026-08-15", [])).toBe("RES-20260815-001");
    expect(bookingRef("2026-08-15", ["RES-20260815-001", "RES-20260815-002"])).toBe(
      "RES-20260815-003",
    );
  });
  it("statut de fidélité", () =>
    expect([0, 1, 2, 3].map(loyaltyOf)).toEqual([
      "Prospect",
      "Nouveau voyageur",
      "Voyageur fidèle",
      "Ambassadeur",
    ]));
});

import { hotelProfile } from "@/lib/hotel";
describe("Personnalisation du menu selon les activités", () => {
  it("toutes activités ou aucune : menu complet", () => {
    expect(hotelProfile([]).hidden).toEqual([]);
    expect(hotelProfile(["tous"]).label).toBe("Hôtellerie & gîtes");
  });
  it("petit hôtel : réception en tête, chambres, recouches, petit-déjeuner proposé", () => {
    const p = hotelProfile(["hotel"]);
    expect(p.label).toBe("Petit hôtel");
    expect(p.first[0]).toBe("/arrivees-departs");
    expect(p.rename["/logements"]).toBe("Chambres & hébergements");
    expect(p.extraFamilies).toContain("repas");
  });
  it("chambres d'hôtes : petits-déjeuners mis en avant", () => {
    expect(hotelProfile(["chambres_hotes"]).rename["/extras-sejours"]).toBe("Petits-déjeuners & extras");
  });
  it("location saisonnière seule : menu allégé, sans extras", () => {
    const p = hotelProfile(["location_saisonniere"]);
    expect(p.hidden).toEqual(["/extras-sejours", "/prestations"]);
    expect(p.extraFamilies).toEqual([]);
  });
  it("gîte : états des lieux et cautions, prestations nature", () => {
    const p = hotelProfile(["gite"]);
    expect(p.rename["/arrivees-departs"]).toBe("États des lieux, clés & cautions");
    expect(p.extraFamilies).toEqual(["nature", "confort"]);
    expect(p.hidden).toEqual([]);
  });
  it("plusieurs activités : union des besoins", () => {
    const p = hotelProfile(["gite", "chambres_hotes"]);
    expect(p.label).toBe("Hébergement multi-activités");
    expect(p.extraFamilies).toEqual(expect.arrayContaining(["repas", "nature", "confort"]));
  });
});
