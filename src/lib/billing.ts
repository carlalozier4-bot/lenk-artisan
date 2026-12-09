import { toolPackOf } from "./ai-tool-packs";
/**
 * Offres LENK OS et règles d'accès. Fonctions pures (testables) : le code qui parle à Stripe
 * est dans stripe.server.ts, celui qui écrit en base dans le webhook.
 */
export type PlanKey = "autonome" | "visio" | "delegation";
/** Mode de règlement de la licence : en une fois, ou en 3 mensualités sans frais. */
export type PayMode = "full" | "x3";
export const INSTALLMENTS = 3;
export type PlanDef = {
  key: PlanKey;
  /** Nom commercial court (les clés techniques restent autonome / visio / delegation : elles sont stockées en base). */
  short: string;
  name: string;
  /** Licence d'utilisation (TTC en centimes ; LENK est en franchise de TVA : prix TTC = prix payé), payée en une fois ou en 3 fois. */
  upfront?: number;
  /** Tarif mensuel définitif : frais de fonctionnement (Essentiel, Accompagné) ou abonnement (Abonnement). */
  monthly: number;
  /** Paliers dégressifs AVANT le tarif définitif (récompense de la fidélité). Une résiliation puis un nouvel achat repartent du 1er palier. */
  ladder?: { months: number; amount: number }[];
  /** Aide au paramétrage en visio, payée une seule fois en option (offre Abonnement). */
  setupAddon?: number;
  /** Engagement sur les frais mensuels, en mois (absent = sans engagement). */
  commitmentMonths?: number;
  mode: "subscription";
};

/** Pas d'engagement perpétuel en droit français (art. 1210 du Code civil) : la durée ferme est de 24 mois, puis reconduction mensuelle résiliable. */

/**
 * Grille tarifaire de LENK OS Artisans & Créateurs (TTC, centimes), « grille douce » choisie le 9 déc. 2026.
 * Frais de fonctionnement fixes (pas de paliers dégressifs dans cette version).
 * - autonome   = « Essentiel »    : licence + frais de fonctionnement, engagement ferme 24 mois.
 * - visio      = « Accompagné »   : licence incluant le paramétrage complet en visio + mêmes frais.
 * - delegation = « Abonnement »   : mensuel sans licence ni engagement, aide au paramétrage en option (paiement unique).
 * Profil « societe » (et ses variantes de taille) = atelier avec salariés ; « solo » = sans salarié.
 * Un prix absent du catalogue Stripe est créé à la volée au paiement.
 */
export const PLANS: Record<PlanKey, PlanDef> = {
  autonome: {
    key: "autonome",
    short: "Essentiel",
    name: "LENK OS Artisans & Créateurs — Essentiel",
    upfront: 29_000,
    monthly: 2_900,
    commitmentMonths: 24,
    mode: "subscription",
  },
  visio: {
    key: "visio",
    short: "Accompagné",
    name: "LENK OS Artisans & Créateurs — Accompagné (paramétrage complet en visio)",
    upfront: 49_000,
    monthly: 2_900,
    commitmentMonths: 24,
    mode: "subscription",
  },
  delegation: {
    key: "delegation",
    short: "Abonnement",
    name: "LENK OS Artisans & Créateurs — Abonnement mensuel",
    monthly: 5_900,
    setupAddon: 24_000,
    mode: "subscription",
  },
};

/** Deux grilles : « societe » (atelier avec salariés) et « solo » (micro-entreprise ou EI SANS salarié). */
export type Profile = "societe" | "societe_s" | "societe_l" | "solo";
/** Une seule taille d'atelier dans cette version : les trois profils « société » ont le même tarif. */
export const SIZE_BANDS = [
  { profile: "societe", label: "Atelier avec salariés", max: Infinity },
] as const;
export const profileForUnits = (_units: number): Profile => "societe";
export const PLANS_SOLO: Record<PlanKey, PlanDef> = {
  autonome: { ...PLANS.autonome, upfront: 19_000, monthly: 1_900 },
  visio: { ...PLANS.visio, upfront: 34_000, monthly: 1_900 },
  delegation: { ...PLANS.delegation, monthly: 3_900, setupAddon: 15_000 },
};
export const PLANS_S = PLANS;
export const PLANS_L = PLANS;
export const plansFor = (profile: Profile | undefined): Record<PlanKey, PlanDef> =>
  profile === "solo"
    ? PLANS_SOLO
    : profile === "societe_s"
      ? PLANS_S
      : profile === "societe_l"
        ? PLANS_L
        : PLANS;
export const isProfile = (v: unknown): v is Profile =>
  v === "societe" || v === "societe_s" || v === "societe_l" || v === "solo";
/** Le tarif solo est réservé aux EI et micro-entrepreneurs sans salarié (has_employees inconnu = déclaré par le client, à confirmer). */
export function soloEligible(
  legalForm: string | null | undefined,
  taxRegime: string | null | undefined,
  hasEmployees: boolean | null | undefined,
): boolean {
  const kind = LEGAL_KIND[legalForm ?? ""];
  const individual =
    kind === "micro" ||
    kind === "ei" ||
    String(taxRegime ?? "").startsWith("micro") ||
    taxRegime === "ei_reel";
  return individual && hasEmployees !== true;
}
const LEGAL_KIND: Record<string, string> = {
  "Micro-entreprise": "micro",
  "Entreprise individuelle (régime réel)": "ei",
};

/** Tarif mensuel du mois n (1 = premier mois). */
export function monthlyAt(def: PlanDef, month: number): number {
  let left = month;
  for (const step of def.ladder ?? []) {
    if (left <= step.months) return step.amount;
    left -= step.months;
  }
  return def.monthly;
}
/** Premier tarif mensuel (celui du checkout). */
export const startMonthly = (def: PlanDef): number => monthlyAt(def, 1);
export function feesOver(def: PlanDef, months: number): number {
  let total = 0;
  for (let m = 1; m <= months; m++) total += monthlyAt(def, m);
  return total;
}

/** Montant d'une mensualité de licence (3 fois sans frais). */
/** Mensualité de la licence en 3 fois, arrondie au centime inférieur (la cliente ne paie jamais plus que le prix affiché). */
export const installmentAmount = (def: PlanDef): number =>
  def.upfront ? Math.floor(def.upfront / INSTALLMENTS) : 0;
export const canSplit = (def: PlanDef): boolean => !!def.upfront;
/** Premier prélèvement selon le choix du client. */
export function firstCharge(def: PlanDef, pay: PayMode, setup: boolean): number {
  const licence = def.upfront
    ? pay === "x3" && canSplit(def)
      ? installmentAmount(def)
      : def.upfront
    : 0;
  return licence + startMonthly(def) + (setup && def.setupAddon ? def.setupAddon : 0);
}
/** Coût sur 12 mois, pour comparer les offres honnêtement. */
export function firstYearCost(def: PlanDef, setup = false): number {
  return (def.upfront ?? 0) + feesOver(def, 12) + (setup && def.setupAddon ? def.setupAddon : 0);
}
/** Coût total sur la durée d'engagement (ou 12 mois sans engagement). */
export function commitmentCost(def: PlanDef): number {
  return (def.upfront ?? 0) + feesOver(def, def.commitmentMonths ?? 12);
}

/**
 * Échéancier de l'abonnement Stripe : une phase par groupe de mois consécutifs au même montant.
 * `installment` = la mensualité de licence est encore due pendant ces mois (3 premiers mois, paiement en 3 fois).
 * La dernière phase (tarif définitif) dure 1 itération puis l'échéancier est libéré : l'abonnement continue seul.
 */
export function buildPhases(
  def: PlanDef,
  split: boolean,
): { iterations: number; fee: number; installment: boolean }[] {
  // Couvre les paliers ET les 3 mensualités de licence (sans palier, les mensualités 2 et 3 doivent quand même être prélevées).
  const total = Math.max((def.ladder ?? []).reduce((n, s) => n + s.months, 0) + 1, split ? INSTALLMENTS + 1 : 1);
  const phases: { iterations: number; fee: number; installment: boolean }[] = [];
  for (let m = 1; m <= total; m++) {
    const fee = monthlyAt(def, m),
      installment = split && m <= INSTALLMENTS;
    const last = phases[phases.length - 1];
    if (last && last.fee === fee && last.installment === installment) last.iterations += 1;
    else phases.push({ iterations: 1, fee, installment });
  }
  return phases;
}

/** Packs de lectures IA supplémentaires (sans expiration). Prix TTC en centimes, à garder identiques au catalogue Stripe (clé lenk_<pack>). */
export type PackKey = "pack10" | "pack30" | "pack80" | "pack150";
export const AI_PACKS: Record<
  PackKey,
  { key: PackKey; name: string; credits: number; amount: number }
> = {
  pack10: { key: "pack10", name: "LENK OS — Pack 10 lectures IA", credits: 10, amount: 500 },
  pack30: { key: "pack30", name: "LENK OS — Pack 30 lectures IA", credits: 30, amount: 1200 },
  pack80: { key: "pack80", name: "LENK OS — Pack 80 lectures IA", credits: 80, amount: 2900 },
  pack150: { key: "pack150", name: "LENK OS — Pack 150 lectures IA", credits: 150, amount: 4900 },
};
export function isPackKey(v: unknown): v is PackKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(AI_PACKS, v);
}

/**
 * Messages de l'assistant (bulle de chat) : 4 offerts à l'inscription (une fois), puis 2 offerts par mois, puis crédits de messages.
 * Un message coûte environ 0,10 € à LENK : à l'unité 1,50 €, et des packs dégressifs.
 * Prix TTC en centimes (franchise de TVA). Catalogue Stripe facultatif : clé lenk_<pack>, sinon prix créé à la volée.
 */
export type ChatPackKey = "chat1" | "chat10" | "chat30" | "chat100";
export const CHAT_WELCOME = 4;
export const CHAT_FREE_PER_MONTH = 2;
export const CHAT_PACKS: Record<
  ChatPackKey,
  { key: ChatPackKey; name: string; credits: number; amount: number }
> = {
  chat1: { key: "chat1", name: "LENK OS — 1 message assistant IA", credits: 1, amount: 150 },
  chat10: {
    key: "chat10",
    name: "LENK OS — Pack 10 messages assistant IA",
    credits: 10,
    amount: 1000,
  },
  chat30: {
    key: "chat30",
    name: "LENK OS — Pack 30 messages assistant IA",
    credits: 30,
    amount: 2400,
  },
  chat100: {
    key: "chat100",
    name: "LENK OS — Pack 100 messages assistant IA",
    credits: 100,
    amount: 7000,
  },
};
/** Conseiller fiscal IA : 1 question offerte par mois, puis crédits (1 crédit = 1 question). Prix TTC en centimes (franchise de TVA). Catalogue Stripe : clés lenk_fiscal2, lenk_fiscal5, lenk_fiscal10. */
export type FiscalPackKey = "fiscal2" | "fiscal5" | "fiscal10";
export const FISCAL_FREE_PER_MONTH = 1;
export const FISCAL_PACKS: Record<
  FiscalPackKey,
  { key: FiscalPackKey; name: string; credits: number; amount: number }
> = {
  fiscal2: {
    key: "fiscal2",
    name: "LENK OS — 2 questions conseiller fiscal IA",
    credits: 2,
    amount: 390,
  },
  fiscal5: {
    key: "fiscal5",
    name: "LENK OS — 5 questions conseiller fiscal IA",
    credits: 5,
    amount: 790,
  },
  fiscal10: {
    key: "fiscal10",
    name: "LENK OS — 10 questions conseiller fiscal IA",
    credits: 10,
    amount: 1690,
  },
};
export function isFiscalPackKey(v: unknown): v is FiscalPackKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(FISCAL_PACKS, v);
}
export function isChatPackKey(v: unknown): v is ChatPackKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(CHAT_PACKS, v);
}

/**
 * Analyse IA des relevés bancaires (remarques + dépenses par poste) : 2 analyses offertes par entreprise, puis crédits.
 * Coût réel d'une analyse : de l'ordre de 0,05 à 0,30 €. Vente à l'unité et en packs (le pack de 12 couvre un relevé par mois pendant un an, sans abonnement).
 */
export type AnalysisPackKey = "analyse1" | "analyse6" | "analyse12";
export const ANALYSIS_FREE = 2;
/** Imports de relevés offerts à l'inscription (une seule fois, sans renouvellement mensuel) : compteur distinct des lectures de factures et des analyses. */
export const STATEMENT_IMPORTS_FREE = 2;
/** Imports supplémentaires de relevés, au-delà des 2 offerts à l'inscription : pack de 12 imports pour 9 € (0,75 € l'import), sans expiration. */
export const IMPORT_PACK = {
  key: "import12",
  name: "LENK OS — Pack 12 imports de relevés bancaires",
  credits: 12,
  amount: 900,
} as const;
/** Pack de chantiers VIP supplémentaires, achetable d'avance : 5 chantiers pour 8 € (au lieu du supplément à l'unité). Les crédits n'expirent pas. */
export const VIP_PACK = {
  key: "vip5",
  name: "LENK OS — 5 chantiers VIP supplémentaires",
  credits: 5,
  amount: 800,
} as const;
export const isVipPackKey = (v: unknown): v is typeof VIP_PACK.key => v === VIP_PACK.key;
export const isImportPackKey = (v: unknown): v is typeof IMPORT_PACK.key => v === IMPORT_PACK.key;
export const ANALYSIS_PACKS: Record<
  AnalysisPackKey,
  { key: AnalysisPackKey; name: string; credits: number; amount: number }
> = {
  analyse1: { key: "analyse1", name: "LENK OS — 1 analyse IA de relevé", credits: 1, amount: 300 },
  analyse6: {
    key: "analyse6",
    name: "LENK OS — Pack 6 analyses IA de relevés",
    credits: 6,
    amount: 1200,
  },
  analyse12: {
    key: "analyse12",
    name: "LENK OS — Pack 12 analyses IA de relevés (1 par mois sur un an)",
    credits: 12,
    amount: 2400,
  },
};
export function isAnalysisPackKey(v: unknown): v is AnalysisPackKey {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(ANALYSIS_PACKS, v);
}

/** Option « lectures IA illimitées » (abonnement mensuel, clé catalogue lenk_illimitee). Un plafond quotidien anti-abus reste appliqué côté serveur. */
export const AI_UNLIMITED = {
  key: "illimitee",
  name: "LENK OS — Lectures IA illimitées (abonnement mensuel)",
  amount: 5900,
} as const;

/** Lectures offertes une seule fois à l'achat d'une offre à vie (la Délégation Totale a son quota mensuel). */
export const WELCOME_CREDITS = 5;
export const WELCOME_PLANS: readonly PlanKey[] = ["autonome", "visio"];

export const FRANCHISE_MENTION = "TVA non applicable, art. 293 B du CGI";

export function isPlanKey(v: unknown): v is PlanKey {
  return v === "autonome" || v === "visio" || v === "delegation";
}

export type AccessCompany = { subscription_status: string; trial_ends_on: string };
export type AccessState = "active" | "trial" | "trial_expired" | "past_due" | "canceled";

export function accessState(c: AccessCompany, today: string): AccessState {
  if (c.subscription_status === "active") return "active";
  if (c.subscription_status === "past_due") return "past_due";
  if (c.subscription_status === "canceled") return "canceled";
  return c.trial_ends_on >= today ? "trial" : "trial_expired";
}

export function daysLeft(trialEnds: string, today: string): number {
  return Math.max(
    0,
    Math.round(
      (Date.parse(`${trialEnds}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
    ),
  );
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/** Vérifie l'en-tête Stripe-Signature (schéma v1, HMAC-SHA256) avec tolérance d'horloge. */
export async function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowSeconds: number,
  toleranceSeconds = 300,
): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || signatures.length === 0 || !/^\d+$/.test(t)) return false;
  if (Math.abs(nowSeconds - Number(t)) > toleranceSeconds) return false;
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const expected = createHmac("sha256", secret).update(`${t}.${payload}`, "utf8").digest();
  return signatures.some((sig) => {
    if (!/^[0-9a-f]{64}$/i.test(sig)) return false;
    return timingSafeEqual(expected, Buffer.from(sig, "hex"));
  });
}

type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
/** Un champ Stripe « expandable » est soit un id, soit un objet portant l'id. */
const idOf = (v: unknown): string | null =>
  str(v) ?? (v && typeof v === "object" ? str((v as Obj)["id"]) : null);

export type CompanyPatch = {
  subscription_status?: "active" | "past_due" | "canceled";
  plan?: PlanKey;
  stripe_customer_id?: string;
  stripe_subscription_id?: string | null;
  plan_since?: string;
  commitment_ends_on?: string | null;
  /** Offre avec aide au paramétrage : l'équipe doit programmer le rendez-vous d'installation. */
  setup_help_requested_at?: string;
};
export type EventEffect =
  | { kind: "ignore" }
  | {
      kind: "by-company";
      companyId: string;
      patch: CompanyPatch;
      welcome?: { credits: number; sessionId: string };
      schedule?: { subscriptionId: string; plan: PlanKey; split: boolean; profile: Profile };
    }
  | { kind: "by-customer"; customerId: string; patch: CompanyPatch; subscriptionId?: string }
  | { kind: "unlimited-start"; companyId: string; customerId: string; subscriptionId: string }
  | { kind: "credits"; companyId: string; pack: PackKey; credits: number; sessionId: string }
  | {
      kind: "fiscal_credits";
      companyId: string;
      pack: FiscalPackKey;
      credits: number;
      sessionId: string;
    }
  | {
      kind: "chat_credits";
      companyId: string;
      pack: ChatPackKey;
      credits: number;
      sessionId: string;
    }
  | {
      kind: "analysis_credits";
      companyId: string;
      pack: AnalysisPackKey;
      credits: number;
      sessionId: string;
    }
  | { kind: "import_credits"; companyId: string; pack: string; credits: number; sessionId: string }
  | { kind: "vip_credits"; companyId: string; pack: string; credits: number; sessionId: string }
  | {
      kind: "tool_credits";
      companyId: string;
      tool: string;
      pack: string;
      credits: number;
      sessionId: string;
    }
  | {
      kind: "voice_order";
      companyId: string;
      orderId: string;
      sessionId: string;
      paidCents: number;
    };

/**
 * Traduit un événement Stripe en modification de l'entreprise.
 * - Achat : on retrouve l'entreprise par client_reference_id (posé par nous à la création de la session).
 * - Tous les autres événements : par l'identifiant client Stripe enregistré à l'achat.
 */
export function effectOfEvent(event: {
  type: string;
  created: number;
  data: { object: Obj };
}): EventEffect {
  const o = event.data.object;
  const at = new Date(event.created * 1000).toISOString();
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      if (o["payment_status"] !== "paid" && o["payment_status"] !== "no_payment_required")
        return { kind: "ignore" };
      const companyId = str(o["client_reference_id"]);
      const meta = o["metadata"] as Obj | null;
      if (str(meta?.["kind"]) === "ai_credits") {
        // Les crédits sont déduits du pack payé (jamais d'un nombre fourni par le client).
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isPackKey(pack) || !sessionId) return { kind: "ignore" };
        return { kind: "credits", companyId, pack, credits: AI_PACKS[pack].credits, sessionId };
      }
      if (str(meta?.["kind"]) === "fiscal_credits") {
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isFiscalPackKey(pack) || !sessionId) return { kind: "ignore" };
        return {
          kind: "fiscal_credits",
          companyId,
          pack,
          credits: FISCAL_PACKS[pack].credits,
          sessionId,
        };
      }
      if (str(meta?.["kind"]) === "chat_credits") {
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isChatPackKey(pack) || !sessionId) return { kind: "ignore" };
        return {
          kind: "chat_credits",
          companyId,
          pack,
          credits: CHAT_PACKS[pack].credits,
          sessionId,
        };
      }
      if (str(meta?.["kind"]) === "analysis_credits") {
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isAnalysisPackKey(pack) || !sessionId) return { kind: "ignore" };
        return {
          kind: "analysis_credits",
          companyId,
          pack,
          credits: ANALYSIS_PACKS[pack].credits,
          sessionId,
        };
      }
      if (str(meta?.["kind"]) === "import_credits") {
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isImportPackKey(pack) || !sessionId) return { kind: "ignore" };
        return { kind: "import_credits", companyId, pack, credits: IMPORT_PACK.credits, sessionId };
      }
      if (str(meta?.["kind"]) === "tool_credits") {
        const tool = str(meta?.["tool"]) ?? "",
          pack = str(meta?.["pack"]) ?? "",
          sessionId = str(o["id"]);
        const def = toolPackOf(tool, pack);
        if (!companyId || !def || !sessionId) return { kind: "ignore" };
        return { kind: "tool_credits", companyId, tool, pack, credits: def.credits, sessionId };
      }
      if (str(meta?.["kind"]) === "vip_credits") {
        const pack = str(meta?.["pack"]),
          sessionId = str(o["id"]);
        if (!companyId || !isVipPackKey(pack) || !sessionId) return { kind: "ignore" };
        return { kind: "vip_credits", companyId, pack, credits: VIP_PACK.credits, sessionId };
      }
      if (str(meta?.["kind"]) === "voice_credits") {
        // Les crédits viennent de la commande enregistrée par le serveur ; le montant réglé doit correspondre au panier.
        const orderId = str(meta?.["order"]),
          sessionId = str(o["id"]),
          paid = o["amount_total"];
        if (!companyId || !orderId || !sessionId || typeof paid !== "number")
          return { kind: "ignore" };
        return { kind: "voice_order", companyId, orderId, sessionId, paidCents: paid };
      }
      if (str(meta?.["kind"]) === "ai_unlimited") {
        const customerId = idOf(o["customer"]),
          subscriptionId = idOf(o["subscription"]);
        if (!companyId || !customerId || !subscriptionId) return { kind: "ignore" };
        return { kind: "unlimited-start", companyId, customerId, subscriptionId };
      }
      const plan = str(meta?.["plan"]);
      const customerId = idOf(o["customer"]);
      if (!companyId || !isPlanKey(plan) || !customerId) return { kind: "ignore" };
      const rawProfile = str(meta?.["profile"]);
      const profile: Profile = isProfile(rawProfile) ? rawProfile : "societe";
      const def = plansFor(profile)[plan];
      const patch: CompanyPatch = {
        subscription_status: "active",
        plan,
        stripe_customer_id: customerId,
        plan_since: at,
        stripe_subscription_id: idOf(o["subscription"]),
        commitment_ends_on: def.commitmentMonths
          ? addMonths(at.slice(0, 10), def.commitmentMonths)
          : null,
        ...(plan === "visio" || str(meta?.["setup"]) === "1"
          ? { setup_help_requested_at: at }
          : {}),
      };
      const sessionId = str(o["id"]);
      // Échéancier (frais dégressifs, licence en 3 fois) posé par le webhook : tout vient de notre grille, jamais de la requête.
      const sub = idOf(o["subscription"]);
      const schedule =
        sub && (def.ladder || (str(meta?.["pay"]) === "x3" && canSplit(def)))
          ? {
              schedule: {
                subscriptionId: sub,
                plan,
                profile,
                split: str(meta?.["pay"]) === "x3" && canSplit(def),
              },
            }
          : {};
      return WELCOME_PLANS.includes(plan) && sessionId
        ? {
            kind: "by-company",
            companyId,
            patch,
            welcome: { credits: WELCOME_CREDITS, sessionId: `welcome_${sessionId}` },
            ...schedule,
          }
        : { kind: "by-company", companyId, patch, ...schedule };
    }
    case "invoice.paid": {
      const customerId = idOf(o["customer"]);
      const sub = idOf(o["subscription"]);
      if (!customerId || !sub) return { kind: "ignore" };
      return {
        kind: "by-customer",
        customerId,
        subscriptionId: sub,
        patch: { subscription_status: "active" },
      };
    }
    case "invoice.payment_failed":
    case "charge.dispute.created": {
      const customerId = idOf(o["customer"]);
      const sub = event.type === "invoice.payment_failed" ? idOf(o["subscription"]) : null;
      return customerId
        ? {
            kind: "by-customer",
            customerId,
            ...(sub ? { subscriptionId: sub } : {}),
            patch: { subscription_status: "past_due" },
          }
        : { kind: "ignore" };
    }
    case "customer.subscription.updated": {
      const customerId = idOf(o["customer"]);
      const status = str(o["status"]);
      if (!customerId || !status) return { kind: "ignore" };
      const sub = str(o["id"]);
      const withSub = sub ? { subscriptionId: sub } : {};
      if (status === "active" || status === "trialing")
        return {
          kind: "by-customer",
          customerId,
          ...withSub,
          patch: { subscription_status: "active" },
        };
      if (status === "past_due" || status === "unpaid")
        return {
          kind: "by-customer",
          customerId,
          ...withSub,
          patch: { subscription_status: "past_due" },
        };
      if (status === "canceled")
        return {
          kind: "by-customer",
          customerId,
          ...withSub,
          patch: { subscription_status: "canceled" },
        };
      return { kind: "ignore" };
    }
    case "customer.subscription.deleted": {
      const customerId = idOf(o["customer"]);
      const sub = str(o["id"]);
      return customerId
        ? {
            kind: "by-customer",
            customerId,
            ...(sub ? { subscriptionId: sub } : {}),
            patch: { subscription_status: "canceled" },
          }
        : { kind: "ignore" };
    }
    case "charge.refunded": {
      const customerId = idOf(o["customer"]);
      // Remboursement total uniquement : un remboursement partiel ne retire pas l'accès.
      return customerId && o["refunded"] === true
        ? { kind: "by-customer", customerId, patch: { subscription_status: "canceled" } }
        : { kind: "ignore" };
    }
    default:
      return { kind: "ignore" };
  }
}
