import { describe, expect, it } from "vitest";
import { forecastCash, outstandingTTC, riskOf } from "@/lib/cash-forecast";
const today = "2026-11-13";
const inv = (o: Record<string, unknown>) => ({ id: "i", issue_date: "2026-10-01", status: "En attente", payable_ttc: 1000, ...o });
describe("prévision de trésorerie", () => {
  it("reste à encaisser = net à payer moins encaissements, jamais négatif", () => {
    expect(outstandingTTC(inv({}), [{ invoice_id: "i", amount_ttc: 400 }])).toBe(600);
    expect(outstandingTTC(inv({}), [{ invoice_id: "i", amount_ttc: 2000 }])).toBe(0);
    expect(outstandingTTC(inv({ status: "Payée" }), [])).toBe(0);
    expect(outstandingTTC(inv({ issue_date: null }), [])).toBe(0);
  });
  it("répartit les échéances par période et enchaîne les soldes", () => {
    const f = forecastCash({
      balance: 10_000, today, cushion: 5_000,
      invoices: [inv({ id: "a", due_date: "2026-11-30" }), inv({ id: "b", due_date: "2026-12-30", payable_ttc: 2000 }), inv({ id: "c", due_date: "2027-02-01", payable_ttc: 500 }), inv({ id: "d", due_date: "2027-06-01" })],
      receipts: [],
      charges: [{ monthly_amount: 1500 }, { monthly_amount: 500, active: false }],
      variableOut: [100, 0, 200],
    });
    expect(f.horizons.map((h) => h.inflows)).toEqual([1000, 2000, 500]);
    expect(f.horizons.map((h) => Math.round(h.balance))).toEqual([9400, 9900, 8700]);
    expect(f.lowest).toEqual({ balance: 8700, days: 90 });
    expect(f.netCushion).toBe(3700);
    expect(f.risk).toBe("healthy");
  });
  it("une facture en retard est attendue dès la 1re période", () => {
    const f = forecastCash({ balance: 0, today, cushion: 0, invoices: [inv({ due_date: "2026-10-20" })], receipts: [], charges: [], variableOut: [0, 0, 0] });
    expect(f.overdue).toBe(1000);
    expect(f.horizons[0]!.inflows).toBe(1000);
  });
  it("signale découvert et vigilance", () => {
    expect(riskOf(-1, 10_000)).toBe("overdraft");
    expect(riskOf(5_000, 10_000)).toBe("watch");
    expect(riskOf(10_000, 10_000)).toBe("healthy");
    const f = forecastCash({ balance: 1_000, today, cushion: 10_000, invoices: [], receipts: [], charges: [{ monthly_amount: 800 }], variableOut: [0, 0, 0] });
    expect(f.risk).toBe("overdraft");
    expect(f.lowest.days).toBe(90);
  });
});
