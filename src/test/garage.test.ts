import { describe, expect, it } from "vitest";
import {
  cleanLines,
  conflicts,
  ingredientsLine,
  isoToParis,
  mondayOf,
  needsReminder,
  parisToIso,
  PRESETS,
  presetLines,
  quoteTotals,
  rateFor,
  type QuoteLine,
} from "@/lib/garage";
import { autoProfile, DEFAULT_AUTO_SETTINGS } from "@/lib/auto";

const s = DEFAULT_AUTO_SETTINGS;

describe("devis atelier", () => {
  it("chiffre main-d'œuvre, pièces et peinture avec la TVA", () => {
    const lines: QuoteLine[] = [
      { kind: "mo", label: "Plaquettes", qty: 1.5, unit_price: 60, rate: "T1" },
      { kind: "piece", label: "Jeu de plaquettes", qty: 1, unit_price: 45 },
      { kind: "piece", label: "Disques", qty: 2, unit_price: 50, discount: 10 },
      { kind: "peinture", label: "Pare-chocs", qty: 2, unit_price: 65, rate: "Peinture" },
      { kind: "ingredients", label: "Ingrédients", qty: 2, unit_price: 30 },
    ];
    const t = quoteTotals(lines, 0.2);
    expect(t.labour).toBe(90);
    expect(t.parts).toBe(135);
    expect(t.paint).toBe(190);
    expect(t.hours).toBe(3.5);
    expect(t.ht).toBe(415);
    expect(t.vat).toBe(83);
    expect(t.ttc).toBe(498);
  });

  it("prend les taux horaires du dirigeant", () => {
    const custom = { ...s, rate_mech_t2: 78.5, rate_paint: 70 };
    expect(rateFor(custom, "T2")).toBe(78.5);
    const lines = presetLines(PRESETS.Carrosserie[0]!, custom);
    expect(lines.find((l) => l.kind === "peinture")!.unit_price).toBe(70);
    const ing = lines.find((l) => l.kind === "ingredients")!;
    expect(ing.qty).toBe(2.5);
    expect(ing.unit_price).toBe(custom.paint_ingredients_rate);
    expect(ingredientsLine([{ kind: "mo", label: "x", qty: 1, unit_price: 1 }], s)).toBeNull();
  });

  it("nettoie les lignes reçues", () => {
    expect(
      cleanLines([
        { kind: "mo", label: " Vidange ", qty: "0,5", unit_price: 60, rate: "T1" },
        { kind: "piece", label: "", qty: 1, unit_price: 5 },
        { kind: "hack", label: "x", qty: 1, unit_price: 1 },
        { kind: "piece", label: "Filtre", qty: -2, unit_price: 9.999, discount: 150 },
      ]),
    ).toEqual([
      { kind: "mo", label: "Vidange", qty: 0, unit_price: 60, rate: "T1" },
      { kind: "piece", label: "Filtre", qty: 0, unit_price: 10, discount: 100 },
    ]);
  });
});

describe("agendas mécanique et carrosserie", () => {
  const appt = (id: string, workshop: string, start: string, end: string, extra = {}) => ({
    id,
    ref: id,
    workshop,
    status: "Confirmé",
    starts_at: start,
    ends_at: end,
    ...extra,
  });

  it("signale un véhicule attendu dans les deux ateliers en même temps", () => {
    const c = conflicts([
      appt("A", "Mécanique", "2026-12-01T08:00:00Z", "2026-12-01T10:00:00Z", {
        customer_vehicle_id: "v1",
      }),
      appt("B", "Carrosserie", "2026-12-01T09:00:00Z", "2026-12-01T12:00:00Z", {
        customer_vehicle_id: "v1",
      }),
      appt("C", "Carrosserie", "2026-12-01T10:00:00Z", "2026-12-01T11:00:00Z", {
        customer_vehicle_id: "v2",
      }),
      appt("D", "Mécanique", "2026-12-01T13:00:00Z", "2026-12-01T14:00:00Z", {
        customer_vehicle_id: "v1",
      }),
    ]);
    expect(c).toHaveLength(1);
    expect(c[0]!.reason).toContain("mécanique et en carrosserie");
  });

  it("signale un véhicule de courtoisie prêté deux fois et ignore les annulés", () => {
    const c = conflicts([
      appt("A", "Mécanique", "2026-12-01T08:00:00Z", "2026-12-01T10:00:00Z", {
        courtesy_car_id: "k",
      }),
      appt("B", "Mécanique", "2026-12-01T09:00:00Z", "2026-12-01T11:00:00Z", {
        courtesy_car_id: "k",
      }),
      appt("C", "Mécanique", "2026-12-01T09:00:00Z", "2026-12-01T11:00:00Z", {
        courtesy_car_id: "k",
        status: "Annulé",
      }),
    ]);
    expect(c).toHaveLength(1);
  });

  it("rappelle la veille, une seule fois, seulement les rendez-vous pris à l'avance", () => {
    const now = Date.parse("2026-12-01T10:00:00Z");
    const base = {
      starts_at: "2026-12-02T09:00:00Z",
      created_at: "2026-11-25T10:00:00Z",
      status: "Confirmé",
      reminder_sent_at: null,
      client_email: "client@exemple.fr",
    };
    expect(needsReminder(base, now)).toBe(true);
    expect(needsReminder({ ...base, reminder_sent_at: "2026-12-01T08:00:00Z" }, now)).toBe(false);
    expect(needsReminder({ ...base, created_at: "2026-12-01T09:00:00Z" }, now)).toBe(false);
    expect(needsReminder({ ...base, starts_at: "2026-12-03T12:00:00Z" }, now)).toBe(false);
    expect(needsReminder({ ...base, client_email: "" }, now)).toBe(false);
    expect(needsReminder({ ...base, status: "Annulé" }, now)).toBe(false);
  });

  it("convertit l'heure de Paris, été comme hiver", () => {
    expect(parisToIso("2026-12-01T09:00")).toBe("2026-12-01T08:00:00.000Z");
    expect(parisToIso("2026-07-01T09:00")).toBe("2026-07-01T07:00:00.000Z");
    expect(isoToParis("2026-07-01T07:00:00.000Z")).toBe("2026-07-01T09:00");
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
  });
});

describe("menu des garages", () => {
  it("ouvre les bons onglets selon l'activité", () => {
    const meca = autoProfile(["garage_meca"]);
    expect(meca.label).toBe("Garage mécanique");
    expect(meca.hidden).toEqual(
      expect.arrayContaining([
        "/agenda-carrosserie",
        "/devis-carrosserie",
        "/livre-police",
        "/ventes",
        "/atelier",
      ]),
    );
    expect(meca.hidden).not.toContain("/agenda-mecanique");
    expect(meca.hidden).not.toContain("/dechets");
    const mixte = autoProfile(["garage_mixte"]).hidden;
    expect(mixte).not.toContain("/agenda-carrosserie");
    expect(mixte).not.toContain("/devis-mecanique");
    const vend = autoProfile(["garage_carrosserie", "negoce_vo"]).hidden;
    expect(vend).not.toContain("/livre-police");
    expect(vend).not.toContain("/devis-carrosserie");
    expect(autoProfile(["negoce_vo"]).hidden).toContain("/agenda-mecanique");
  });
});

describe("PDF atelier", () => {
  it("génère le devis et la facture carrosserie", async () => {
    const { buildGarageQuotePdf } = await import("@/lib/garage-pdf");
    const company = {
      id: "c",
      name: "Garage du Centre",
      siret: "12345678900012",
      address: "3 rue des Mécaniciens, Tours",
      email: "garage@exemple.fr",
      phone: "02 47 00 00 00",
    } as never;
    const lines = presetLines(PRESETS.Carrosserie[0]!, s);
    const t = quoteTotals(lines, 0.2);
    const quote = {
      id: "q",
      company_id: "c",
      ref: "DEV-2026-001",
      workshop: "Carrosserie" as const,
      client_id: null,
      client_name: "Julie Martin",
      customer_vehicle_id: null,
      vehicle_label: "Peugeot 208 AB-123-CD",
      mileage: 48210,
      issued_on: "2026-11-25",
      valid_until: "2026-12-10",
      status: "Facturé",
      lines,
      insurer: "MAAF",
      claim_ref: "SIN-4471",
      expert: "Cabinet Expertise 37",
      deductible: 300,
      total_ht: t.ht,
      total_vat: t.vat,
      total_ttc: t.ttc,
      invoice_ref: "FA-2026-001",
      invoiced_on: "2026-11-28",
      notes: "Véhicule de courtoisie fourni.",
      created_at: "2026-11-25T10:00:00Z",
    };
    for (const kind of ["devis", "facture"] as const) {
      const bytes = await buildGarageQuotePdf({ kind, company, quote });
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    }
  });
});
