import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, guestAccess, paymentPlan, reminderDue, shouldAutoCancel, type PayBooking } from "@/lib/hotel-payments";

const b = (o: Partial<PayBooking> = {}): PayBooking => ({ status: "Confirmée", total_ttc: 1000, paid: 0, arrival: "2026-08-15", created_on: "2026-05-01", platform_paid: false, ...o });
describe("échéancier", () => {
  it("acompte 30 % sous 3 jours, solde 14 jours avant l'arrivée", () => {
    const p = paymentPlan(b(), DEFAULT_RULES, "2026-05-02");
    expect(p.deposit).toBe(300);
    expect(p.depositDue).toBe("2026-05-04");
    expect(p.balanceDue).toBe("2026-08-01");
    expect(p.state).toBe("acompte_a_regler");
    expect(p.payNow).toBe(300);
  });
  it("acompte non payé après l'échéance : bloqué", () => {
    const p = paymentPlan(b(), DEFAULT_RULES, "2026-05-10");
    expect(p.state).toBe("acompte_en_retard");
    expect(p.overdueDays).toBe(6);
    expect(guestAccess(p.state)).toBe("bloque");
  });
  it("acompte reçu : résumé seulement jusqu'au solde", () => {
    const p = paymentPlan(b({ paid: 300 }), DEFAULT_RULES, "2026-06-01");
    expect(p.state).toBe("solde_a_venir");
    expect(guestAccess(p.state)).toBe("resume");
  });
  it("solde exigible puis en retard", () => {
    expect(paymentPlan(b({ paid: 300 }), DEFAULT_RULES, "2026-08-01").state).toBe("solde_a_regler");
    const p = paymentPlan(b({ paid: 300 }), DEFAULT_RULES, "2026-08-05");
    expect(p.state).toBe("solde_en_retard");
    expect(p.payNow).toBe(700);
    expect(guestAccess(p.state)).toBe("bloque");
  });
  it("soldé : accès complet", () => {
    const p = paymentPlan(b({ paid: 1000 }), DEFAULT_RULES, "2026-08-10");
    expect(p.state).toBe("soldee");
    expect(guestAccess(p.state)).toBe("complet");
  });
  it("réservation tardive : tout dû dans le délai de l'acompte", () => {
    const p = paymentPlan(b({ created_on: "2026-08-05" }), DEFAULT_RULES, "2026-08-06");
    expect(p.deposit).toBe(1000);
    expect(p.balanceDue).toBe(p.depositDue);
  });
  it("payé à la plateforme : jamais d'impayé", () => {
    const p = paymentPlan(b({ platform_paid: true }), DEFAULT_RULES, "2026-12-01");
    expect(p.state).toBe("plateforme");
    expect(guestAccess(p.state)).toBe("complet");
  });
  it("annulation automatique après la tolérance", () => {
    expect(shouldAutoCancel(paymentPlan(b(), DEFAULT_RULES, "2026-05-06"), DEFAULT_RULES)).toBe(false);
    expect(shouldAutoCancel(paymentPlan(b(), DEFAULT_RULES, "2026-05-07"), DEFAULT_RULES)).toBe(true);
  });
  it("relances espacées de 4 jours, 4 maximum", () => {
    const p = paymentPlan(b(), DEFAULT_RULES, "2026-05-03");
    expect(reminderDue(p, "2026-05-03", 0, null)).toBe(true);
    expect(reminderDue(p, "2026-05-03", 1, "2026-05-01")).toBe(false);
    expect(reminderDue(p, "2026-05-03", 4, null)).toBe(false);
  });
  it("arrondi au centime", () => {
    expect(paymentPlan(b({ total_ttc: 333.33 }), DEFAULT_RULES, "2026-05-02").deposit).toBe(100);
  });
});
