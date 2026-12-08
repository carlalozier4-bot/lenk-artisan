import { describe, expect, it } from "vitest";
import { addMonths, feeFromScale, nextRef, transactionAmounts, type FeeTier } from "./immo";

describe("LENK OS — calculs", () => {
  it("reproduit la vente Durand du classeur (barème TTC)", () => {
    // 380 000 € × 6 % TTC = 22 800 € TTC, soit 19 000 € HT ; rétrocession 60 % = 11 400 €.
    expect(transactionAmounts(380000, 0.06, 0.2, 0.6)).toEqual({
      feeTtc: 22800,
      feeHt: 19000,
      vat: 3800,
      commissionHt: 11400,
      agencyNetHt: 7600,
    });
  });

  it("numérote les références à la suite, par année", () => {
    expect(nextRef("MND", [], 2026)).toBe("MND-2026-001");
    expect(nextRef("MND", ["MND-2026-001", "MND-2026-009", "MND-2025-040", "AUTRE"], 2026)).toBe(
      "MND-2026-010",
    );
  });

  it("choisit la tranche du barème (borne basse incluse, haute exclue)", () => {
    const scale: FeeTier[] = [
      { operation: "vente", min_price: 0, max_price: 100000, rate_ttc: null, fixed_ttc: 6000 },
      { operation: "vente", min_price: 100000, max_price: 300000, rate_ttc: 0.06, fixed_ttc: null },
      { operation: "vente", min_price: 300000, max_price: null, rate_ttc: 0.05, fixed_ttc: null },
      { operation: "location", min_price: 0, max_price: null, rate_ttc: 0.1, fixed_ttc: null },
    ];
    expect(feeFromScale(scale, 85000)).toEqual({ rate_ttc: null, fixed_ttc: 6000 });
    expect(feeFromScale(scale, 100000)).toEqual({ rate_ttc: 0.06, fixed_ttc: null });
    expect(feeFromScale(scale, 750000)).toEqual({ rate_ttc: 0.05, fixed_ttc: null });
    expect(feeFromScale(scale, 9600, "location")).toEqual({ rate_ttc: 0.1, fixed_ttc: null });
    expect(feeFromScale([], 200000)).toBeNull();
  });

  it("calcule l'échéance d'un mandat de 3 mois", () => {
    expect(addMonths("2026-01-10", 3)).toBe("2026-04-10");
  });
});

import { DEFAULT_SETTINGS } from "./payroll";
describe("LENK OS Automobile — paie", () => {
  it("est réglée par défaut sur la convention des services de l'automobile, sans cotisations du bâtiment", () => {
    expect(DEFAULT_SETTINGS.convention).toContain("IDCC 1090");
    expect(DEFAULT_SETTINGS.btp).toBe(false);
    expect(DEFAULT_SETTINGS.caisseConges).toBe(false);
    expect(DEFAULT_SETTINGS.intemperiesRate).toBe(0);
    expect(DEFAULT_SETTINGS.prevoyanceAuto).toBe(false);
  });
});

import { immoAlerts, type Row } from "./immo";
import { commissionLines, commissionStatementPdf } from "./immo-commission-pdf";
describe("LENK OS Immo — alertes et commissions", () => {
  const today = new Date("2026-11-19T10:00:00Z");
  it("signale mandats à échéance, acquéreurs à relancer, DDT, actes et attestations", () => {
    const alerts = immoAlerts(
      {
        mandates: [
          {
            id: "m1",
            ref: "MND-1",
            status: "2. Mandat Actif / En Vente",
            expires_on: "2026-11-25",
          },
          {
            id: "m2",
            ref: "MND-2",
            status: "2. Mandat Actif / En Vente",
            expires_on: "2026-11-01",
          },
          { id: "m3", ref: "MND-3", status: "6. Facturé & Encaissé", expires_on: "2026-11-01" },
        ] as Row[],
        opportunities: [
          {
            id: "o1",
            prospect_name: "Girard",
            status: "En cours",
            last_contact: "2026-11-05",
            stage: 2,
          },
          {
            id: "o2",
            prospect_name: "Renard",
            status: "En cours",
            last_contact: "2026-11-18",
            stage: 3,
          },
        ] as Row[],
        diagnostics: [
          { id: "g1", ref: "DDT-1", mandate_id: "m1", status: "Diagnostic expiré" },
        ] as Row[],
        transactions: [
          { id: "t1", ref: "HON-1", status: "En attente virement notarié", act_date: "2026-11-10" },
        ] as Row[],
        negotiators: [
          { id: "n1", name: "Lucas", cci_expires_on: "2026-12-01", active: true },
        ] as Row[],
      },
      today,
    );
    const titles = alerts.map((a) => a.title);
    expect(titles).toContain("Mandat MND-1 : échéance dans 6 j");
    expect(titles).toContain("Mandat MND-2 échu");
    expect(titles.some((t) => t.includes("MND-3"))).toBe(false);
    expect(titles).toContain("Relancer Girard");
    expect(titles).not.toContain("Relancer Renard");
    expect(titles).toContain("Diagnostic expiré (DDT-1)");
    expect(titles).toContain("Honoraires à encaisser (HON-1)");
    expect(titles).toContain("Attestation de Lucas");
    expect(alerts[0]!.level).toBe("danger");
  });

  it("prépare le relevé de commissions du mois, sans les transactions annulées", async () => {
    const tx = [
      {
        id: "1",
        ref: "HON-1",
        act_date: "2026-11-03",
        status: "Encaissé Notaire",
        amount: 380000,
        fee_ht: 19000,
        retrocession_rate: 0.65,
        commission_ht: 12350,
      },
      {
        id: "2",
        ref: "HON-2",
        act_date: "2026-11-20",
        status: "Annulée",
        amount: 100000,
        fee_ht: 5000,
        retrocession_rate: 0.65,
        commission_ht: 3250,
      },
      {
        id: "3",
        ref: "HON-3",
        act_date: "2026-10-30",
        status: "Facturé",
        amount: 9600,
        fee_ht: 800,
        retrocession_rate: 0.5,
        commission_ht: 400,
      },
    ] as Row[];
    expect(commissionLines(tx, "2026-11").map((t) => t.ref)).toEqual(["HON-1"]);
    const pdf = await commissionStatementPdf({
      agency: "Agence Test",
      negotiator: "Hervé Bernard",
      month: "2026-11",
      transactions: tx,
    });
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
});

import { anonymizedFeedback, buyerChecklist, buyerSteps, sellerSteps } from "./immo-vip";
import { feeInvoiceLine } from "./immo";
describe("LENK OS Immo — VIP et facture d'honoraires", () => {
  it("affiche les étapes de la vente selon le statut du mandat", () => {
    const s = sellerSteps("4. Compromis signé");
    expect(s.filter((x) => x.done).map((x) => x.label)).toEqual([
      "Mandat signé",
      "Bien en vente",
      "Offre d'achat",
    ]);
    expect(s.find((x) => x.current)?.label).toBe("Compromis signé");
    expect(sellerSteps("6. Facturé & Encaissé").every((x) => x.done)).toBe(true);
    expect(buyerSteps(3, false).find((x) => x.current)?.label).toBe("Offre & négociation");
    expect(buyerChecklist(4)).toContain("Coordonnées de votre notaire");
  });
  it("n'expose jamais le nom des visiteurs au vendeur", () => {
    const f = anonymizedFeedback([
      {
        id: "1",
        visitor_name: "Jean Secret",
        visitor_phone: "0600",
        visited_at: "2026-11-10T10:00:00Z",
        feedback_interest: 4,
        feedback_positive: "Lumineux",
      },
    ] as Row[]);
    expect(JSON.stringify(f)).not.toContain("Jean");
    expect(JSON.stringify(f)).not.toContain("0600");
    expect(f[0]).toMatchObject({ date: "2026-11-10", interest: 4, positive: "Lumineux" });
  });
  it("prépare la ligne de facture d'honoraires HT depuis la transaction", () => {
    const l = feeInvoiceLine({
      id: "t",
      operation: "Vente Immobilière",
      property_label: "Maison · Orléans",
      act_date: "2026-10-15",
      fee_ht: 19000,
      mandate_ref: "MND-2026-001",
    } as Row & { mandate_ref: string });
    expect(l).toMatchObject({ quantity: 1, unitPrice: 19000, unit: "forfait" });
    expect(l.name).toContain("mandat n° MND-2026-001");
    expect(l.name).toContain("Honoraires de vente immobilière");
  });
});

describe("clean : colonnes obligatoires laissées vides", () => {
  it("remplace un objectif vide par 0 au lieu de null", async () => {
    const { clean } = await import("./immo-persist");
    const v = clean(
      "immo_negotiators",
      { name: "Hervé Bernard", annual_target: "", retrocession_rate: "40" },
      false,
    ) as Record<string, unknown>;
    expect(v["annual_target"]).toBe(0);
    expect(v["retrocession_rate"]).toBe(0.4);
  });
});
