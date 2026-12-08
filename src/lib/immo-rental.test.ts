import { describe, expect, it } from "vitest";
import {
  callStatus,
  depositDeadline,
  dueDate,
  leasesMissingCall,
  maxDeposit,
  ownerStatement,
  rentCallAmounts,
  rentCallPeriods,
  matchRentTransactions,
  rentalAlerts,
  revisedRent,
  tenantFeeCaps,
} from "./immo-rental";
import { immoAlerts, type Row } from "./immo";
import { ownerStatementPdf, rentReceiptPdf } from "./immo-rental-pdf";

describe("plafonds légaux de la location", () => {
  it("applique les plafonds 2026 par zone et pour l'état des lieux", () => {
    expect(tenantFeeCaps(40, "Zone très tendue")).toEqual({ bail: 484, edl: 121.2 });
    expect(tenantFeeCaps(40, "Zone tendue").bail).toBe(403.6);
    expect(tenantFeeCaps(40, "Autre zone").bail).toBe(322.8);
  });
  it("limite le dépôt à 1 mois (vide) ou 2 mois (meublé)", () => {
    expect(maxDeposit(560, false)).toBe(560);
    expect(maxDeposit(480, true)).toBe(960);
  });
  it("calcule la date limite de restitution du dépôt", () => {
    expect(depositDeadline("2026-01-31", true)).toBe("2026-02-28");
    expect(depositDeadline("2026-01-31", false)).toBe("2026-03-31");
  });
  it("révise le loyer avec l'IRL", () => {
    expect(revisedRent(800, 146.68, 148.37)).toBe(809.22);
    expect(() => revisedRent(800, 0, 148)).toThrow();
  });
});

describe("appels de loyer", () => {
  const lease = {
    start_on: "2026-03-16",
    rent_hc: 620,
    charges: 62,
    payment_day: 5,
    status: "En cours",
  };
  it("fait le prorata le mois d'entrée et le mois de sortie", () => {
    expect(rentCallAmounts(lease, "2026-03")).toEqual({ rent_hc: 320, charges: 32, prorata: true });
    expect(rentCallAmounts(lease, "2026-04")).toEqual({
      rent_hc: 620,
      charges: 62,
      prorata: false,
    });
    expect(rentCallAmounts(lease, "2026-02")).toBeNull();
    expect(
      rentCallAmounts({ ...lease, start_on: "2025-01-01", exit_on: "2026-03-10" }, "2026-03"),
    ).toEqual({
      rent_hc: 200,
      charges: 20,
      prorata: true,
    });
    expect(
      rentCallAmounts({ ...lease, start_on: "2025-01-01", exit_on: "2026-03-10" }, "2026-04"),
    ).toBeNull();
  });
  it("donne le statut d'un appel selon l'échéance", () => {
    const call = { amount_due: 100, amount_paid: 0, period: "2026-03-01" };
    expect(dueDate("2026-03-01", 5)).toBe("2026-03-05");
    expect(callStatus(call, 5, "2026-03-04")).toBe("À encaisser");
    expect(callStatus(call, 5, "2026-03-06")).toBe("En retard");
    expect(callStatus({ ...call, amount_paid: 40 }, 5, "2026-03-04")).toBe("Partiel");
    expect(callStatus({ ...call, amount_paid: 100 }, 5, "2026-03-20")).toBe("Payé");
  });
  it("repère les baux sans appel pour le mois", () => {
    const leases: Row[] = [
      { id: "a", ...lease, start_on: "2025-01-01" },
      { id: "b", ...lease, start_on: "2025-01-01" },
      { id: "c", ...lease, start_on: "2025-01-01", status: "Terminé" },
    ];
    const calls: Row[] = [{ id: "x", lease_id: "a", period: "2026-04-01" }];
    expect(leasesMissingCall(leases, calls, "2026-04").map((l) => l.id)).toEqual(["b"]);
  });
});

describe("compte rendu de gestion", () => {
  it("déduit honoraires et dépenses des loyers encaissés", () => {
    const st = ownerStatement({
      owner: "Mme Aubert",
      month: "2026-03",
      properties: [
        {
          id: "p1",
          ref: "BIEN-1",
          address: "Rue A",
          owner_name: "Mme Aubert",
          management_fee_rate: 0.07,
        },
        {
          id: "p2",
          ref: "BIEN-2",
          address: "Rue B",
          owner_name: "Autre",
          management_fee_rate: 0.07,
        },
      ],
      leases: [{ id: "l1", property_id: "p1" }],
      calls: [
        { id: "c1", lease_id: "l1", amount_paid: 1000, paid_on: "2026-03-04" },
        { id: "c2", lease_id: "l1", amount_paid: 500, paid_on: "2026-02-04" },
      ],
      expenses: [{ id: "e1", property_id: "p1", spent_on: "2026-03-10", amount: 100 }],
    });
    expect(st.lines).toHaveLength(1);
    expect(st).toMatchObject({ collected: 1000, fees: 70, expenses: 100, net: 830 });
  });
  it("produit les PDF (quittance et compte rendu)", async () => {
    const receipt = await rentReceiptPdf({
      agency: { name: "Agence Test" },
      property: {
        id: "p",
        owner_name: "Mme Aubert",
        address: "21 place du Martroi",
        city: "Orléans",
      },
      lease: { id: "l", tenant_name: "Famille Petit" },
      call: {
        id: "c",
        period: "2026-03-01",
        rent_hc: 780,
        charges: 90,
        amount_due: 870,
        amount_paid: 870,
        paid_on: "2026-03-05",
      },
    });
    expect(Buffer.from(receipt.slice(0, 4)).toString()).toBe("%PDF");
    const stmt = await ownerStatementPdf({
      agency: { name: "Agence Test" },
      owner: "Mme Aubert",
      month: "2026-03",
      lines: [
        {
          propertyId: "p",
          propertyRef: "BIEN-1",
          address: "Rue A",
          collected: 1000,
          fees: 70,
          expenses: 100,
          net: 830,
        },
      ],
      totals: { collected: 1000, fees: 70, expenses: 100, net: 830 },
    });
    expect(Buffer.from(stmt.slice(0, 4)).toString()).toBe("%PDF");
  });
});

describe("alertes de la location", () => {
  const today = new Date("2026-04-20T12:00:00Z");
  const properties: Row[] = [{ id: "p1", address: "8 rue des Carmes" }];
  const leases: Row[] = [
    {
      id: "l1",
      property_id: "p1",
      tenant_name: "Léa",
      status: "En cours",
      payment_day: 5,
      start_on: "2025-05-01",
      next_revision_on: "2026-05-01",
    },
    {
      id: "l2",
      property_id: "p1",
      tenant_name: "Éric",
      status: "Terminé",
      exit_on: "2026-03-10",
      deposit: 1100,
      start_on: "2023-01-01",
    },
  ];
  it("signale loyer impayé, révision, dépôt en retard et état des lieux d'entrée manquant", () => {
    const alerts = rentalAlerts(
      {
        properties,
        leases,
        rentCalls: [
          { id: "c1", lease_id: "l1", period: "2026-04-01", amount_due: 620, amount_paid: 0 },
        ],
        inspections: [{ id: "i1", lease_id: "l2", kind: "Sortie", conforming: true }],
      },
      today,
    );
    const ids = alerts.map((a) => a.id);
    expect(ids).toContain("lp-c1");
    expect(ids).toContain("lr-l1");
    expect(ids).toContain("ld-l2");
    expect(ids).toContain("li-l1");
    expect(alerts.find((a) => a.id === "ld-l2")?.level).toBe("danger");
  });
  it("est intégré à immoAlerts et ne signale rien sur un loyer payé", () => {
    const all = immoAlerts(
      {
        properties,
        leases: [leases[0]!],
        rentCalls: [
          { id: "c1", lease_id: "l1", period: "2026-04-01", amount_due: 620, amount_paid: 620 },
        ],
        inspections: [{ id: "i0", lease_id: "l1", kind: "Entrée" }],
      },
      today,
    );
    expect(all.map((a) => a.id)).not.toContain("lp-c1");
    expect(all.map((a) => a.id)).toContain("lr-l1");
  });
});

describe("création mensuelle des appels de loyer", () => {
  it("crée le mois suivant à partir du jour choisi, une seule fois par mois", () => {
    expect(rentCallPeriods("2026-11-25", 26).next).toBeNull();
    expect(rentCallPeriods("2026-11-26", 26).next).toBe("2026-12-01");
    expect(rentCallPeriods("2026-12-28", 26).next).toBe("2027-01-01");
    expect(rentCallPeriods("2026-11-03", undefined).next).toBeNull();
  });
  it("ne crée pas de doublon si l'appel existe déjà et applique le prorata", () => {
    const leases = [
      { id: "a", status: "En cours", start_on: "2026-01-01", rent_hc: 800, charges: 50 },
      { id: "b", status: "En cours", start_on: "2026-12-16", rent_hc: 620, charges: 31 },
      {
        id: "c",
        status: "En cours",
        start_on: "2025-01-01",
        exit_on: "2026-12-10",
        rent_hc: 310,
        charges: 31,
      },
    ] as never[];
    const calls = [{ lease_id: "a", period: "2026-12-01" }] as never[];
    const missing = leasesMissingCall(leases, calls, "2026-12-01") as { id: string }[];
    expect(missing.map((l) => l.id)).toEqual(["b", "c"]);
    expect(rentCallAmounts(leases[1] as never, "2026-12")).toEqual({
      rent_hc: 320,
      charges: 16,
      prorata: true,
    });
    expect(rentCallAmounts(leases[2] as never, "2026-12")).toEqual({
      rent_hc: 100,
      charges: 10,
      prorata: true,
    });
  });
});

describe("rapprochement des virements de loyer", () => {
  const leases = [
    { id: "l1", tenant_name: "Karim Haddad" },
    { id: "l2", tenant_name: "Julie Martin" },
  ];
  const calls = [
    { id: "c1", lease_id: "l1", period: "2026-11-01", amount_due: 520, amount_paid: 250 },
    { id: "c2", lease_id: "l2", period: "2026-11-01", amount_due: 700, amount_paid: 0 },
  ];
  it("reconnaît le nom et le montant, et ignore les sorties d'argent et les virements déjà traités", () => {
    const transactions = [
      { id: "t1", booked_on: "2026-11-05", label: "VIR SEPA HADDAD KARIM LOYER", amount_ttc: 270 },
      { id: "t2", booked_on: "2026-11-06", label: "VIR M MARTIN", amount_ttc: 700 },
      { id: "t3", booked_on: "2026-11-07", label: "PRLV ASSURANCE", amount_ttc: -90 },
      { id: "t4", booked_on: "2026-11-08", label: "VIR HADDAD", amount_ttc: 100 },
    ];
    const r = matchRentTransactions({
      transactions,
      calls,
      leases,
      handledTransactionIds: new Set(["t4"]),
    });
    expect(r.map((p) => [p.transactionId, p.callId, p.confidence])).toEqual(
      [
        ["t2", "c2", "forte"],
        ["t1", "c1", "forte"],
      ].sort((a, b) => 0),
    );
  });
  it("propose un rapprochement moyen sur le seul montant quand un seul loyer correspond", () => {
    const r = matchRentTransactions({
      transactions: [{ id: "t9", booked_on: "2026-11-09", label: "VIREMENT", amount_ttc: 700 }],
      calls,
      leases,
      handledTransactionIds: new Set(),
    });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ callId: "c2", confidence: "moyenne" });
  });
});
