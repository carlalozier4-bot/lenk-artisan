import { describe, expect, it } from "vitest";
import { reminderNeeded, remainingToPay, taxLines, taxPeriods, taxState } from "@/lib/hotel-tax";

const b = (o: Record<string, unknown>) => ({ id: "b", unit_id: "u", arrival: "2026-03-30", departure: "2026-04-03", status: "Confirmée", tourist_tax: 40, tourist_tax_collected_by_channel: false, nights_amount: 0, total_ttc: 0, commission: 0, net_amount: 0, ...o }) as never;
describe("taxe de séjour : périodes et reversement", () => {
  it("périodes selon la périodicité", () => {
    expect(taxPeriods("trimestrielle", 2026, 30)).toHaveLength(4);
    expect(taxPeriods("mensuelle", 2026, 30)).toHaveLength(12);
    expect(taxPeriods("annuelle", 2026, 30)[0]!.due).toBe("2027-01-30");
    expect(taxPeriods("trimestrielle", 2026, 30)[0]!.due).toBe("2026-04-30");
  });
  it("un séjour à cheval est réparti au prorata des nuits", () => {
    const l = taxLines([b({})], "trimestrielle", 2026, 30);
    expect(l[0]!.direct).toBe(20); // 2 nuits sur 4 en T1
    expect(l[1]!.direct).toBe(20);
  });
  it("la taxe collectée par la plateforme n'est pas à reverser par l'hébergeur", () => {
    const l = taxLines([b({ tourist_tax_collected_by_channel: true })], "trimestrielle", 2026, 30);
    expect(l[0]!.direct).toBe(0);
    expect(l[0]!.channel).toBe(20);
  });
  it("états : en cours, à déclarer, en retard, reversée", () => {
    const l = taxLines([b({})], "trimestrielle", 2026, 30)[0]!;
    expect(taxState(l, undefined, "2026-03-15")).toBe("en_cours");
    expect(taxState(l, undefined, "2026-04-10")).toBe("a_declarer");
    expect(taxState(l, undefined, "2026-05-10")).toBe("en_retard");
    expect(taxState(l, { status: "Déclarée" }, "2026-04-10")).toBe("declaree");
    expect(taxState(l, { status: "Reversée" }, "2026-05-10")).toBe("reversee");
  });
  it("reste à reverser", () => {
    const lines = taxLines([b({})], "trimestrielle", 2026, 30);
    expect(remainingToPay(lines, new Map(), "2026-05-01")).toBe(40);
    expect(remainingToPay(lines, new Map([[lines[0]!.start, { status: "Reversée" as const }]]), "2026-05-01")).toBe(20);
  });
  it("rappel : dans les 10 jours avant l'échéance, une fois par semaine", () => {
    expect(reminderNeeded("a_declarer", "2026-04-30", "2026-04-22", null)).toBe(true);
    expect(reminderNeeded("a_declarer", "2026-04-30", "2026-04-10", null)).toBe(false);
    expect(reminderNeeded("en_retard", "2026-04-30", "2026-05-05", "2026-05-01")).toBe(false);
    expect(reminderNeeded("reversee", "2026-04-30", "2026-05-05", null)).toBe(false);
  });
});
