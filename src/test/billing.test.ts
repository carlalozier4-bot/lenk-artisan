// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PLANS_S, PLANS_L, profileForUnits, isProfile, AI_PACKS, AI_UNLIMITED, CHAT_PACKS, PLANS, PLANS_SOLO, plansFor, soloEligible, buildPhases, canSplit, feesOver, installmentAmount, firstCharge, firstYearCost, monthlyAt, accessState, addMonths, daysLeft, effectOfEvent, verifyStripeSignature } from "@/lib/billing";

const sign = (payload: string, secret: string, t: number) => `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex")}`;
const ev = (type: string, object: Record<string, unknown>) => ({ type, created: 1_800_000_000, data: { object } });

describe("offres", () => {
  it("prix TTC en centimes, conformes à la page tarifs", () => {
    expect(PLANS.autonome).toMatchObject({ upfront: 72000, monthly: 3700, commitmentMonths: 24 });
    expect(PLANS.visio).toMatchObject({ upfront: 102000, monthly: 3700, commitmentMonths: 24 });
    expect(PLANS.delegation).toMatchObject({ monthly: 14500, setupAddon: 27000 });
    expect(PLANS.delegation.commitmentMonths).toBeUndefined();
    // 3 fois sans frais : les mensualités reconstituent exactement la licence.
    for (const p of [PLANS.autonome, PLANS.visio]) { expect(canSplit(p)).toBe(true); expect(installmentAmount(p) * 3).toBe(p.upfront); }
    expect(canSplit(PLANS.delegation)).toBe(false);
    expect(firstCharge(PLANS.autonome, "x3", false)).toBe(24000 + 6700);
    expect(firstCharge(PLANS.visio, "full", false)).toBe(102000 + 6700);
    expect(firstCharge(PLANS.delegation, "full", true)).toBe(14500 + 27000);
  });
  it("frais dégressifs : 67 € x4, 57 € x4, 47 € x4, puis 37 €", () => {
    const m = (n: number) => monthlyAt(PLANS.autonome, n);
    expect([m(1), m(4), m(5), m(8), m(9), m(12), m(13), m(40)]).toEqual([6700, 6700, 5700, 5700, 4700, 4700, 3700, 3700]);
    expect(feesOver(PLANS.autonome, 12)).toBe(4 * 6700 + 4 * 5700 + 4 * 4700);
    expect(monthlyAt(PLANS.delegation, 1)).toBe(14500);
    expect(firstYearCost(PLANS.autonome)).toBe(72000 + 4 * 6700 + 4 * 5700 + 4 * 4700);
  });
  it("cohérence : Essentiel < Accompagné < Abonnement sur 12 mois", () => {
    const y = (k: "autonome" | "visio" | "delegation") => firstYearCost(PLANS[k]);
    expect(y("autonome")).toBeLessThan(y("visio"));
    expect(y("visio")).toBeLessThan(y("delegation"));
  });
  it("grille Solo (EI / micro sans salarié) : moins chère et cohérente", () => {
    for (const k of ["autonome", "visio", "delegation"] as const) expect(firstYearCost(PLANS_SOLO[k])).toBeLessThan(firstYearCost(PLANS[k]));
    expect(firstYearCost(PLANS_SOLO.autonome)).toBeLessThan(firstYearCost(PLANS_SOLO.visio));
    expect(firstYearCost(PLANS_SOLO.visio)).toBeLessThan(firstYearCost(PLANS_SOLO.delegation));
    for (const p of [PLANS_SOLO.autonome, PLANS_SOLO.visio]) expect(canSplit(p)).toBe(true);
    expect([1, 5, 9, 13].map((m) => monthlyAt(PLANS_SOLO.autonome, m))).toEqual([3700, 3200, 2700, 2200]);
    expect(plansFor("solo")).toBe(PLANS_SOLO);
    expect(plansFor(undefined)).toBe(PLANS);
  });
  it("paliers société selon le nombre de véhicules en stock : Solo < 1-20 < 21-50 < 51+, sur chaque offre", () => {
    for (const k of ["autonome", "visio", "delegation"] as const) {
      const y = [PLANS_SOLO, PLANS_S, PLANS, PLANS_L].map((g) => firstYearCost(g[k]));
      expect([...y].sort((a, b) => a - b)).toEqual(y);
      expect(new Set(y).size).toBe(4);
    }
    for (const g of [PLANS_S, PLANS_L]) {
      for (const p of [g.autonome, g.visio]) expect(canSplit(p)).toBe(true);
      expect(firstYearCost(g.autonome)).toBeLessThan(firstYearCost(g.visio));
      expect(firstYearCost(g.visio)).toBeLessThan(firstYearCost(g.delegation));
    }
    expect([1, 5, 9, 13].map((m) => monthlyAt(PLANS_S.autonome, m))).toEqual([5700, 4700, 3700, 3200]);
    expect([1, 5, 9, 13].map((m) => monthlyAt(PLANS_L.autonome, m))).toEqual([9500, 8500, 7500, 6500]);
    expect(PLANS.autonome.upfront).toBe(72_000); // grille 21 à 50
  });
  it("palier choisi selon le nombre de véhicules en stock", () => {
    expect([1, 20, 21, 35, 50, 51, 120].map(profileForUnits)).toEqual(["societe_s", "societe_s", "societe", "societe", "societe", "societe_l", "societe_l"]);
    expect(plansFor("societe_s")).toBe(PLANS_S);
    expect(plansFor("societe_l")).toBe(PLANS_L);
    expect(isProfile("societe_l")).toBe(true);
    expect(isProfile("grand")).toBe(false);
  });
  it("le palier voyage jusqu'au webhook (métadonnées) et inconnu = grille 21 à 50", () => {
    const mk = (profile: string) => effectOfEvent(ev("checkout.session.completed", { payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", subscription: "sub_1", metadata: { plan: "autonome", pay: "full", profile } }));
    expect(mk("societe_l")).toMatchObject({ schedule: { profile: "societe_l" } });
    expect(mk("societe_s")).toMatchObject({ schedule: { profile: "societe_s" } });
    expect(mk("n'importe quoi")).toMatchObject({ schedule: { profile: "societe" } });
  });
  it("éligibilité au tarif Solo", () => {
    expect(soloEligible("Micro-entreprise", null, false)).toBe(true);
    expect(soloEligible(null, "micro_acre", null)).toBe(true);
    expect(soloEligible(null, "ei_reel", false)).toBe(true);
    expect(soloEligible("Micro-entreprise", "micro_classique", true)).toBe(false);
    expect(soloEligible("SARL", "societe_is", false)).toBe(false);
    expect(soloEligible(null, null, false)).toBe(false);
  });
  it("le webhook utilise la grille du profil acheté", () => {
    const e = effectOfEvent(ev("checkout.session.completed", { payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", subscription: "sub_1", metadata: { plan: "visio", pay: "x3", profile: "solo" } }));
    expect(e).toMatchObject({ schedule: { plan: "visio", split: true, profile: "solo" } });
  });
  it("échéancier Stripe", () => {
    expect(buildPhases(PLANS.autonome, false)).toEqual([{ iterations: 4, fee: 6700, installment: false }, { iterations: 4, fee: 5700, installment: false }, { iterations: 4, fee: 4700, installment: false }, { iterations: 1, fee: 3700, installment: false }]);
    expect(buildPhases(PLANS.visio, true)).toEqual([{ iterations: 3, fee: 6700, installment: true }, { iterations: 1, fee: 6700, installment: false }, { iterations: 4, fee: 5700, installment: false }, { iterations: 4, fee: 4700, installment: false }, { iterations: 1, fee: 3700, installment: false }]);
    // Sans palier ni 3 fois, rien à échelonner.
    expect(buildPhases(PLANS.delegation, false)).toEqual([{ iterations: 1, fee: 14500, installment: false }]);
  });
});

describe("accès", () => {
  it("essai, expiré, actif, impayé, résilié", () => {
    expect(accessState({ subscription_status: "trial", trial_ends_on: "2026-11-27" }, "2026-11-13")).toBe("trial");
    expect(accessState({ subscription_status: "trial", trial_ends_on: "2026-11-12" }, "2026-11-13")).toBe("trial_expired");
    expect(accessState({ subscription_status: "active", trial_ends_on: "2020-01-01" }, "2026-11-13")).toBe("active");
    expect(accessState({ subscription_status: "past_due", trial_ends_on: "2030-01-01" }, "2026-11-13")).toBe("past_due");
    expect(accessState({ subscription_status: "canceled", trial_ends_on: "2030-01-01" }, "2026-11-13")).toBe("canceled");
    expect(daysLeft("2026-11-27", "2026-11-13")).toBe(14);
    expect(daysLeft("2026-11-01", "2026-11-13")).toBe(0);
  });
  it("ajoute des mois sans déborder (31 janvier + 1 mois)", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2026-11-13", 12)).toBe("2027-11-13");
  });
});

describe("signature webhook", () => {
  const payload = '{"id":"evt_1"}', secret = "whsec_test", now = 1_800_000_000;
  it("accepte une signature valide", async () => {
    expect(await verifyStripeSignature(payload, sign(payload, secret, now), secret, now)).toBe(true);
  });
  it("refuse mauvais secret, corps modifié, horodatage trop ancien, en-tête absent", async () => {
    expect(await verifyStripeSignature(payload, sign(payload, "autre", now), secret, now)).toBe(false);
    expect(await verifyStripeSignature(payload + " ", sign(payload, secret, now), secret, now)).toBe(false);
    expect(await verifyStripeSignature(payload, sign(payload, secret, now - 3600), secret, now)).toBe(false);
    expect(await verifyStripeSignature(payload, null, secret, now)).toBe(false);
    expect(await verifyStripeSignature(payload, "t=abc,v1=zz", secret, now)).toBe(false);
  });
});

describe("événements Stripe", () => {
  const paid = { payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", metadata: { plan: "autonome" } };
  it("licence payée en une fois : accès actif, abonnement des frais et engagement de 12 mois", () => {
    const e = effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "autonome", pay: "full" } }));
    expect(e).toMatchObject({ kind: "by-company", companyId: "co-1", patch: { subscription_status: "active", plan: "autonome", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", commitment_ends_on: "2029-01-15" } });
    expect(e).toMatchObject({ schedule: { subscriptionId: "sub_1", plan: "autonome", split: false } });
  });
  it("licence en 3 fois : le webhook doit limiter la mensualité à 3 prélèvements, montant tiré de la grille", () => {
    const e = effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "visio", pay: "x3", installment_amount: "1" } }));
    expect(e).toMatchObject({ schedule: { subscriptionId: "sub_1", plan: "visio", split: true } });
    // Une offre sans licence ne peut pas être payée en 3 fois, quoi que dise la requête.
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "delegation", pay: "x3" } }))).not.toHaveProperty("schedule");
  });
  it("offre Accompagné ou option visio : l'équipe doit prendre rendez-vous", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "visio" } }))).toMatchObject({ patch: { setup_help_requested_at: expect.any(String) } });
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "delegation", setup: "1" } }))).toMatchObject({ patch: { setup_help_requested_at: expect.any(String) } });
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_1", metadata: { plan: "autonome" } }))).not.toMatchObject({ patch: { setup_help_requested_at: expect.any(String) } });
  });
  it("abonnement mensuel : sans engagement", () => {
    const e = effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { plan: "delegation" }, subscription: "sub_1" }));
    expect(e).toMatchObject({ patch: { plan: "delegation", stripe_subscription_id: "sub_1", commitment_ends_on: null } });
  });
  it("ne donne pas l'accès tant que le paiement n'est pas confirmé", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, payment_status: "unpaid" })).kind).toBe("ignore");
  });
  it("ignore une session sans entreprise, sans offre connue ou sans client", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, client_reference_id: null })).kind).toBe("ignore");
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { plan: "gratuit" } })).kind).toBe("ignore");
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, customer: null })).kind).toBe("ignore");
  });
  it("cycle de vie de l'abonnement", () => {
    expect(effectOfEvent(ev("invoice.payment_failed", { customer: "cus_1" }))).toMatchObject({ kind: "by-customer", patch: { subscription_status: "past_due" } });
    expect(effectOfEvent(ev("invoice.paid", { customer: "cus_1", subscription: "sub_1" }))).toMatchObject({ patch: { subscription_status: "active" } });
    expect(effectOfEvent(ev("invoice.paid", { customer: "cus_1", subscription: null })).kind).toBe("ignore");
    expect(effectOfEvent(ev("customer.subscription.updated", { customer: { id: "cus_1" }, status: "unpaid" }))).toMatchObject({ customerId: "cus_1", patch: { subscription_status: "past_due" } });
    expect(effectOfEvent(ev("customer.subscription.deleted", { customer: "cus_1" }))).toMatchObject({ patch: { subscription_status: "canceled" } });
  });
  it("litige : suspend ; remboursement : total seulement", () => {
    expect(effectOfEvent(ev("charge.dispute.created", { customer: "cus_1" }))).toMatchObject({ patch: { subscription_status: "past_due" } });
    expect(effectOfEvent(ev("charge.refunded", { customer: "cus_1", refunded: false })).kind).toBe("ignore");
    expect(effectOfEvent(ev("charge.refunded", { customer: "cus_1", refunded: true }))).toMatchObject({ patch: { subscription_status: "canceled" } });
  });
  it("ignore les autres événements", () => {
    expect(effectOfEvent(ev("customer.created", {})).kind).toBe("ignore");
  });
});

describe("packs de lectures IA", () => {
  const pack = { id: "cs_1", payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", metadata: { kind: "ai_credits", pack: "pack80", credits: "999999" } };
  it("crédite le nombre du pack payé, jamais un nombre fourni dans les métadonnées", () => {
    expect(effectOfEvent(ev("checkout.session.completed", pack))).toEqual({ kind: "credits", companyId: "co-1", pack: "pack80", credits: 80, sessionId: "cs_1" });
  });
  it("ignore un paiement non abouti ou un pack inconnu", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...pack, payment_status: "unpaid" })).kind).toBe("ignore");
    expect(effectOfEvent(ev("checkout.session.completed", { ...pack, metadata: { kind: "ai_credits", pack: "gratuit" } })).kind).toBe("ignore");
  });
  it("un pack n'active aucune offre", () => {
    expect(effectOfEvent(ev("checkout.session.completed", pack)).kind).not.toBe("by-company");
  });
});

describe("lectures offertes et option illimitée", () => {
  const paid = { id: "cs_9", payment_status: "paid", client_reference_id: "co-1", customer: "cus_1" };
  it("offre 5 lectures une seule fois pour les offres à vie, pas pour la Délégation", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { plan: "autonome" } }))).toMatchObject({ kind: "by-company", welcome: { credits: 5, sessionId: "welcome_cs_9" } });
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { plan: "visio" } }))).toMatchObject({ welcome: { credits: 5 } });
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { plan: "delegation" }, subscription: "sub_1" }))).not.toHaveProperty("welcome");
  });
  it("l'option illimitée n'active aucune offre", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, subscription: "sub_u", metadata: { kind: "ai_unlimited" } }))).toEqual({ kind: "unlimited-start", companyId: "co-1", customerId: "cus_1", subscriptionId: "sub_u" });
    expect(effectOfEvent(ev("checkout.session.completed", { ...paid, metadata: { kind: "ai_unlimited" } })).kind).toBe("ignore");
  });
  it("les événements d'abonnement portent l'identifiant de l'abonnement", () => {
    expect(effectOfEvent(ev("customer.subscription.deleted", { id: "sub_u", customer: "cus_1" }))).toMatchObject({ kind: "by-customer", subscriptionId: "sub_u" });
    expect(effectOfEvent(ev("invoice.payment_failed", { customer: "cus_1", subscription: "sub_u" }))).toMatchObject({ subscriptionId: "sub_u" });
  });
  it("tarifs des packs", () => {
    expect(Object.values(AI_PACKS).map((p) => [p.credits, p.amount])).toEqual([[10, 500], [30, 1200], [80, 2900], [150, 4900]]);
    expect(AI_UNLIMITED.amount).toBe(5900);
  });
});

describe("messages de l'assistant", () => {
  const pack = { id: "cs_c1", payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", metadata: { kind: "chat_credits", pack: "chat30", credits: "999999" } };
  it("crédite les messages du pack payé et pas les lectures de factures", () => {
    expect(effectOfEvent(ev("checkout.session.completed", pack))).toEqual({ kind: "chat_credits", companyId: "co-1", pack: "chat30", credits: 30, sessionId: "cs_c1" });
  });
  it("ignore un paiement non abouti ou un pack inconnu", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...pack, payment_status: "unpaid" })).kind).toBe("ignore");
    expect(effectOfEvent(ev("checkout.session.completed", { ...pack, metadata: { kind: "chat_credits", pack: "gratuit" } })).kind).toBe("ignore");
  });
  it("le message à l'unité coûte 1,50 € et les packs sont dégressifs", () => {
    expect(CHAT_PACKS.chat1.amount).toBe(150);
    const per = Object.values(CHAT_PACKS).map((p) => p.amount / p.credits);
    expect([...per].sort((a, b) => b - a)).toEqual(per);
  });
});

describe("tarifs des analyses de relevés", () => {
  it("3 € l'unité, 12 € les 6, 24 € les 12", async () => {
    const { ANALYSIS_PACKS, STATEMENT_IMPORTS_FREE, CHAT_WELCOME, CHAT_FREE_PER_MONTH } = await import("@/lib/billing");
    expect(Object.values(ANALYSIS_PACKS).map((p) => [p.credits, p.amount])).toEqual([[1, 300], [6, 1200], [12, 2400]]);
    expect(STATEMENT_IMPORTS_FREE).toBe(2); // offerts à l'inscription, pas de renouvellement mensuel
    expect([CHAT_WELCOME, CHAT_FREE_PER_MONTH]).toEqual([4, 2]); // assistant : 4 à l'inscription puis 2 par mois
  });
});

describe("import supplémentaire de relevé", () => {
  it("pack de 12 imports pour 9 €, crédité par le webhook", async () => {
    const { IMPORT_PACK, effectOfEvent } = await import("@/lib/billing");
    expect(IMPORT_PACK.amount).toBe(900); expect(IMPORT_PACK.credits).toBe(12);
    const e = effectOfEvent(ev("checkout.session.completed", { id: "cs_1", payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", metadata: { kind: "import_credits", pack: "import12" } }));
    expect(e).toEqual({ kind: "import_credits", companyId: "co-1", pack: "import12", credits: 12, sessionId: "cs_1" });
  });
  it("pack de chantiers VIP : 5 crédits pour 8 €, crédités une fois payé, jamais sur un pack inconnu", async () => {
    const { VIP_PACK, effectOfEvent } = await import("@/lib/billing");
    expect(VIP_PACK.amount).toBe(800); expect(VIP_PACK.credits).toBe(5);
    const paid = (pack: string, status = "paid") => effectOfEvent(ev("checkout.session.completed", { id: "cs_v", payment_status: status, client_reference_id: "co-1", customer: "cus_1", metadata: { kind: "vip_credits", pack } }));
    expect(paid("vip5")).toEqual({ kind: "vip_credits", companyId: "co-1", pack: "vip5", credits: 5, sessionId: "cs_v" });
    expect(paid("vip999")).toEqual({ kind: "ignore" });
    expect(paid("vip5", "unpaid")).toEqual({ kind: "ignore" });
  });
});

describe("commandes vocales : événement Stripe", () => {
  const ev = (meta: Record<string, string>, extra: Record<string, unknown> = {}) => ({ type: "checkout.session.completed", created: 1, data: { object: { id: "cs_1", payment_status: "paid", client_reference_id: "c1", amount_total: 1500, metadata: meta, ...extra } } });
  it("renvoie la commande enregistrée et le montant réglé, sans jamais lire de crédits dans la session", () => {
    expect(effectOfEvent(ev({ kind: "voice_credits", order: "o1" }))).toEqual({ kind: "voice_order", companyId: "c1", orderId: "o1", sessionId: "cs_1", paidCents: 1500 });
  });
  it("ignore une session sans commande ou sans montant", () => {
    expect(effectOfEvent(ev({ kind: "voice_credits" })).kind).toBe("ignore");
    expect(effectOfEvent(ev({ kind: "voice_credits", order: "o1" }, { amount_total: undefined })).kind).toBe("ignore");
  });
});

describe("achat de questions du conseiller fiscal", () => {
  const sess = { id: "cs_f1", payment_status: "paid", client_reference_id: "co-1", customer: "cus_1", metadata: { kind: "fiscal_credits", pack: "fiscal10", credits: "999999" } };
  it("crédite d'après le catalogue serveur, jamais d'après les métadonnées", () => {
    expect(effectOfEvent(ev("checkout.session.completed", sess))).toEqual({ kind: "fiscal_credits", companyId: "co-1", pack: "fiscal10", credits: 10, sessionId: "cs_f1" });
  });
  it("ignore un pack inconnu et un paiement non réglé", () => {
    expect(effectOfEvent(ev("checkout.session.completed", { ...sess, metadata: { kind: "fiscal_credits", pack: "gratuit" } })).kind).toBe("ignore");
    expect(effectOfEvent(ev("checkout.session.completed", { ...sess, payment_status: "unpaid" })).kind).not.toBe("fiscal_credits");
  });
});
