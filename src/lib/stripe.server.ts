/**
 * Client Stripe minimal (API REST via fetch) : le SDK officiel n'est pas installé.
 * Clé : STRIPE_SECRET_KEY (de préférence une clé restreinte rk_…), jamais côté navigateur.
 */
import { VOICE_PACKS, type VoicePackKey } from "./voice";
import {
  AI_PACKS,
  AI_UNLIMITED,
  ANALYSIS_PACKS,
  CHAT_PACKS,
  FISCAL_PACKS,
  IMPORT_PACK,
  VIP_PACK,
  FRANCHISE_MENTION,
  PLANS,
  plansFor,
  INSTALLMENTS,
  buildPhases,
  canSplit,
  installmentAmount,
  startMonthly,
  type PayMode,
  type Profile,
  type AnalysisPackKey,
  type ChatPackKey,
  type FiscalPackKey,
  type PackKey,
  type PlanKey,
} from "./billing";

const STRIPE_API = "https://api.stripe.com";
const STRIPE_VERSION = "2026-10-28.endive";

export class StripeError extends Error {}

/** Encode un objet imbriqué au format attendu par Stripe : a[b][0][c]=… */
export function encodeForm(
  value: unknown,
  prefix = "",
  out = new URLSearchParams(),
): URLSearchParams {
  if (value === undefined || value === null) return out;
  if (Array.isArray(value)) value.forEach((v, i) => encodeForm(v, `${prefix}[${i}]`, out));
  else if (typeof value === "object")
    for (const [k, v] of Object.entries(value)) encodeForm(v, prefix ? `${prefix}[${k}]` : k, out);
  else out.append(prefix, String(value));
  return out;
}

async function stripe<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  idempotencyKey?: string,
  account?: string,
  apiKey?: string,
): Promise<T> {
  // apiKey : clé du compte Stripe de l'artisane (mode « compte direct »), sinon la clé de la plateforme.
  const key = apiKey || process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new StripeError("Le paiement n'est pas encore configuré (STRIPE_SECRET_KEY).");
  const response = await fetch(`${STRIPE_API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": STRIPE_VERSION,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      ...(account ? { "Stripe-Account": account } : {}),
    },
    ...(body ? { body: encodeForm(body).toString() } : {}),
  });
  const json = (await response.json().catch(() => ({}))) as { error?: { message?: string } } & T;
  if (!response.ok)
    throw new StripeError(json.error?.message ?? `Stripe a répondu ${response.status}`);
  return json;
}

export async function createCustomer(input: { companyId: string; email: string; name: string }) {
  return stripe<{ id: string }>(
    "POST",
    "/v1/customers",
    {
      email: input.email,
      name: input.name,
      metadata: { company_id: input.companyId },
    },
    `customer-${input.companyId}`,
  );
}

/** Prix du catalogue Stripe par clé de recherche ; null si absent ou si le montant diffère de notre grille (on crée alors le prix à la volée). */
async function catalogPrice(lookupKey: string, amount: number): Promise<string | null> {
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(lookupKey)}`,
    );
    const price = res.data[0];
    return price && price.unit_amount === amount ? price.id : null;
  } catch {
    return null;
  }
}

/** Clé de catalogue du tarif mensuel : le tarif définitif garde sa clé historique. */
const feeKey = (amount: number, abonnement: boolean, sfx = "") =>
  abonnement
    ? `lenk_abonnement${sfx}`
    : amount === 3_900
      ? "lenk_frais_mensuels"
      : `lenk_frais_${amount / 100}`;

async function line(lookupKey: string, amount: number, name: string, recurring: boolean) {
  const id = await catalogPrice(lookupKey, amount);
  return id
    ? { quantity: 1, price: id }
    : {
        quantity: 1,
        price_data: {
          currency: "eur",
          unit_amount: amount,
          product_data: { name },
          ...(recurring ? { recurring: { interval: "month" } } : {}),
        },
      };
}

/**
 * Souscription d'une offre. Toutes les offres sont un abonnement Stripe (frais de fonctionnement ou abonnement mensuel) ;
 * la licence et l'aide au paramétrage s'y ajoutent : en une fois (ligne ponctuelle sur la 1re facture) ou en 3 mensualités
 * (ligne récurrente que le webhook limite ensuite à 3 prélèvements).
 */
export async function createCheckoutSession(input: {
  plan: PlanKey;
  companyId: string;
  customerId: string;
  origin: string;
  pay?: PayMode;
  setup?: boolean;
  profile?: Profile;
}) {
  const profile = input.profile ?? "societe";
  const sfx =
    profile === "solo"
      ? "_solo"
      : profile === "societe_s"
        ? "_s"
        : profile === "societe_l"
          ? "_l"
          : "";
  const def = plansFor(profile)[input.plan];
  const split = input.pay === "x3" && canSplit(def);
  const setup = !!input.setup && !!def.setupAddon;
  const start = startMonthly(def);
  const items = [
    await line(
      feeKey(start, input.plan === "delegation", sfx),
      start,
      input.plan === "delegation"
        ? "LENK OS — Abonnement mensuel"
        : "LENK OS — Frais de fonctionnement (hébergement, mises à jour, support)",
      true,
    ),
  ];
  if (def.upfront) {
    items.push(
      split
        ? await line(
            `lenk_licence${sfx}_${input.plan}_x3`,
            installmentAmount(def),
            `${def.name} — licence, mensualité (1/${INSTALLMENTS})`,
            true,
          )
        : await line(
            `lenk_licence${sfx}_${input.plan}`,
            def.upfront,
            `${def.name} — licence`,
            false,
          ),
    );
  }
  if (setup && def.setupAddon)
    items.push(
      await line(
        `lenk_aide_parametrage${sfx}`,
        def.setupAddon,
        "LENK OS — Aide au paramétrage en visio (paiement unique)",
        false,
      ),
    );
  const metadata = {
    plan: input.plan,
    pay: split ? "x3" : "full",
    setup: setup ? "1" : "0",
    profile,
  };
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: input.companyId,
    metadata,
    line_items: items,
    subscription_data: { metadata: { ...metadata, company_id: input.companyId } },
    custom_text: {
      submit: {
        message: `${FRANCHISE_MENTION}.${def.commitmentMonths ? ` Frais de fonctionnement : engagement de ${def.commitmentMonths} mois.` : ""}`,
      },
    },
    success_url: `${input.origin}/tarifs?paiement=ok${input.plan === "visio" || setup ? "&aide=1" : ""}`,
    cancel_url: `${input.origin}/tarifs?paiement=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/**
 * Pose l'échéancier de l'abonnement : frais dégressifs (69 → 59 → 49 → 39 €) et, si la licence est payée en 3 fois,
 * mensualité de licence limitée à 3 prélèvements. L'échéancier est libéré à la fin : l'abonnement continue au tarif définitif.
 * Les prix des paliers viennent du catalogue Stripe (clés lenk_frais_*) ; si l'un manque, on échoue (Stripe rejoue l'événement).
 */
export async function applyFeeSchedule(
  subscriptionId: string,
  planKey: PlanKey,
  split: boolean,
  profile: Profile = "societe",
) {
  const def = plansFor(profile)[planKey];
  const phases = buildPhases(def, split);
  const sub = await stripe<{
    items: { data: { price: { id: string; unit_amount: number | null } }[] };
  }>("GET", `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
  const current = sub.items.data.map((i) => ({ id: i.price.id, amount: i.price.unit_amount }));
  const inst = split ? current.find((i) => i.amount === installmentAmount(def)) : undefined;
  if (split && !inst)
    throw new StripeError("Échéancier : ligne de mensualité introuvable dans l'abonnement.");
  const feeAmounts = [...new Set(phases.map((p) => p.fee))];
  const feePrice = new Map<number, string>();
  for (const amount of feeAmounts) {
    const id = await catalogPrice(feeKey(amount, false), amount);
    if (!id)
      throw new StripeError(`Échéancier : prix ${amount / 100} € absent du catalogue Stripe.`);
    feePrice.set(amount, id);
  }
  const schedule = await stripe<{ id: string; phases: { start_date: number }[] }>(
    "POST",
    "/v1/subscription_schedules",
    { from_subscription: subscriptionId },
    `sched-${subscriptionId}`,
  );
  const start = schedule.phases[0]?.start_date;
  if (!start) throw new StripeError("Échéancier : date de début introuvable.");
  await stripe(
    "POST",
    `/v1/subscription_schedules/${schedule.id}`,
    {
      end_behavior: "release",
      phases: phases.map((p, i) => ({
        ...(i === 0 ? { start_date: start } : {}),
        iterations: p.iterations,
        proration_behavior: "none",
        items: [
          { price: feePrice.get(p.fee), quantity: 1 },
          ...(p.installment && inst ? [{ price: inst.id, quantity: 1 }] : []),
        ],
      })),
    },
    `sched-set-${subscriptionId}`,
  );
}

/** Achat d'un pack de lectures IA (paiement unique). */
export async function createPackCheckoutSession(input: {
  pack: PackKey;
  companyId: string;
  customerId: string;
  origin: string;
  saveCard?: boolean;
}) {
  const def = AI_PACKS[input.pack];
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${input.pack}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    client_reference_id: input.companyId,
    metadata: { kind: "ai_credits", pack: input.pack },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "ai_credits", pack: input.pack },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/depenses?credits=ok`,
    cancel_url: `${input.origin}/depenses?credits=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/** Achat de messages pour l'assistant (paiement unique). */
export async function createChatPackCheckoutSession(input: {
  pack: ChatPackKey;
  companyId: string;
  customerId: string;
  origin: string;
  saveCard?: boolean;
}) {
  const def = CHAT_PACKS[input.pack];
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${input.pack}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    client_reference_id: input.companyId,
    metadata: { kind: "chat_credits", pack: input.pack },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "chat_credits", pack: input.pack },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/depenses?chat=ok`,
    cancel_url: `${input.origin}/depenses?chat=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/** Achat de questions pour le conseiller fiscal IA (paiement unique). */
export async function createFiscalPackCheckoutSession(input: {
  pack: FiscalPackKey;
  companyId: string;
  customerId: string;
  origin: string;
  saveCard?: boolean;
}) {
  const def = FISCAL_PACKS[input.pack];
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${input.pack}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    client_reference_id: input.companyId,
    metadata: { kind: "fiscal_credits", pack: input.pack },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "fiscal_credits", pack: input.pack },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/app?fiscal=ok`,
    cancel_url: `${input.origin}/app?fiscal=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/** Achat d'analyses IA de relevés bancaires (paiement unique). */
export async function createAnalysisPackCheckoutSession(input: {
  pack: AnalysisPackKey;
  companyId: string;
  customerId: string;
  origin: string;
  saveCard?: boolean;
}) {
  const def = ANALYSIS_PACKS[input.pack];
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${input.pack}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    client_reference_id: input.companyId,
    metadata: { kind: "analysis_credits", pack: input.pack },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "analysis_credits", pack: input.pack },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/livre-recettes?analyse=ok`,
    cancel_url: `${input.origin}/livre-recettes?analyse=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/** Option « lectures IA illimitées » (abonnement mensuel). */
export async function createUnlimitedCheckoutSession(input: {
  companyId: string;
  customerId: string;
  origin: string;
}) {
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${AI_UNLIMITED.key}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === AI_UNLIMITED.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "subscription",
    customer: input.customerId,
    client_reference_id: input.companyId,
    metadata: { kind: "ai_unlimited" },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: AI_UNLIMITED.amount,
              product_data: { name: AI_UNLIMITED.name },
              recurring: { interval: "month" },
            },
          },
    ],
    subscription_data: { metadata: { kind: "ai_unlimited", company_id: input.companyId } },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/depenses?illimitee=ok`,
    cancel_url: `${input.origin}/depenses?illimitee=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/**
 * Portail Stripe SANS résiliation en libre-service, pour les offres Essentiel et Accompagné
 * pendant leur engagement ferme de 24 mois (CGV art. 7.2). Créé une seule fois, retrouvé par ses métadonnées.
 * L'Abonnement (sans engagement) garde le portail par défaut, où la résiliation reste possible.
 */
async function lockedPortalConfiguration(): Promise<string> {
  const list = await stripe<{ data: { id: string; metadata?: Record<string, string> }[] }>(
    "GET",
    "/v1/billing_portal/configurations?active=true&limit=100",
  );
  const found = list.data.find((c) => c.metadata?.["lenk"] === "engagement");
  if (found) return found.id;
  const created = await stripe<{ id: string }>("POST", "/v1/billing_portal/configurations", {
    business_profile: { headline: "LENK OS : moyen de paiement et factures" },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ["email", "address", "name"] },
      subscription_cancel: { enabled: false },
    },
    metadata: { lenk: "engagement" },
  });
  return created.id;
}

export async function createPortalSession(input: {
  customerId: string;
  origin: string;
  underCommitment?: boolean;
}) {
  // Sous engagement : jamais de repli sur le portail par défaut (il permettrait de résilier).
  const configuration = input.underCommitment ? await lockedPortalConfiguration() : undefined;
  return stripe<{ url: string }>("POST", "/v1/billing_portal/sessions", {
    customer: input.customerId,
    return_url: `${input.origin}/parametres`,
    ...(configuration ? { configuration } : {}),
  });
}

/** Achat d'un import supplémentaire de relevé bancaire (pack de 12 imports, paiement unique, 9 €). */
export async function createImportCheckoutSession(input: {
  companyId: string;
  customerId: string;
  origin: string;
  saveCard?: boolean;
}) {
  const def = IMPORT_PACK;
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${def.key}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    client_reference_id: input.companyId,
    metadata: { kind: "import_credits", pack: def.key },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "import_credits", pack: def.key },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/livre-recettes?import=ok`,
    cancel_url: `${input.origin}/livre-recettes?import=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

export async function createVipPackCheckoutSession(input: {
  companyId: string;
  customerId: string;
  origin: string;
}) {
  const def = VIP_PACK;
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${def.key}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    client_reference_id: input.companyId,
    metadata: { kind: "vip_credits", pack: def.key },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: { footer: FRANCHISE_MENTION, metadata: { kind: "vip_credits", pack: def.key } },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/clients?vip=ok`,
    cancel_url: `${input.origin}/clients?vip=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/**
 * Supplément « chantier VIP au-delà du quota ». Idempotent par chantier (clés d'idempotence Stripe).
 * - Offre à abonnement : ligne en attente, ajoutée automatiquement à la prochaine facture de l'abonnement.
 * - Offre à paiement unique : facture envoyée par e-mail par Stripe, payable sous 7 jours.
 */
export async function billVipExtra(input: {
  projectId: string;
  projectName: string;
  customerId: string;
  amountCents: number;
  subscription: boolean;
}): Promise<{ invoiceId: string | null }> {
  const description = `Chantier VIP supplémentaire — ${input.projectName}`.slice(0, 250);
  await stripe(
    "POST",
    "/v1/invoiceitems",
    {
      customer: input.customerId,
      amount: input.amountCents,
      currency: "eur",
      description,
      metadata: { kind: "vip_extra", project_id: input.projectId },
    },
    `vip-extra-item-${input.projectId}`,
  );
  if (input.subscription) return { invoiceId: null };
  const invoice = await stripe<{ id: string }>(
    "POST",
    "/v1/invoices",
    {
      customer: input.customerId,
      collection_method: "send_invoice",
      days_until_due: 7,
      pending_invoice_items_behavior: "include",
      footer: FRANCHISE_MENTION,
      metadata: { kind: "vip_extra", project_id: input.projectId },
    },
    `vip-extra-invoice-${input.projectId}`,
  );
  await stripe(
    "POST",
    `/v1/invoices/${invoice.id}/finalize`,
    {},
    `vip-extra-finalize-${input.projectId}`,
  );
  await stripe("POST", `/v1/invoices/${invoice.id}/send`, {}, `vip-extra-send-${input.projectId}`);
  return { invoiceId: invoice.id };
}

/** Commandes vocales : un seul paiement pour le panier entier (une ligne de facture par taille de pack). Crédité par le webhook à partir de la commande enregistrée. */
export async function createVoiceCheckoutSession(input: {
  companyId: string;
  customerId: string;
  origin: string;
  orderId: string;
  packs: { pack: VoicePackKey; qty: number }[];
  saveCard?: boolean;
}) {
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    client_reference_id: input.companyId,
    metadata: { kind: "voice_credits", order: input.orderId },
    ...(input.saveCard ? { payment_intent_data: { setup_future_usage: "off_session" } } : {}),
    line_items: await Promise.all(
      input.packs.map(async (p) => {
        // Catalogue Stripe (clé lenk_<pack>) si le prix y est identique ; sinon prix créé à la volée.
        let priceId: string | null = null;
        try {
          const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
            "GET",
            `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${p.pack}`)}`,
          );
          const price = res.data[0];
          priceId = price && price.unit_amount === VOICE_PACKS[p.pack].amount ? price.id : null;
        } catch {
          /* repli sur un prix créé à la volée */
        }
        return priceId
          ? { quantity: p.qty, price: priceId }
          : {
              quantity: p.qty,
              price_data: {
                currency: "eur",
                unit_amount: VOICE_PACKS[p.pack].amount,
                product_data: {
                  name: `LENK OS — Pack ${VOICE_PACKS[p.pack].credits} commandes vocales`,
                },
              },
            };
      }),
    ),
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "voice_credits", order: input.orderId },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/clients?voix=ok`,
    cancel_url: `${input.origin}/clients?voix=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/**
 * Prélèvement hors session sur la carte déjà enregistrée par le dirigeant (consentement donné à l'activation du rachat automatique).
 * La clé d'idempotence identifie la commande : un même rachat ne peut jamais être débité deux fois.
 * Si la banque demande une authentification, le paiement échoue et le rachat se met en pause.
 */
export async function chargeOffSession(input: {
  customerId: string;
  amount: number;
  key: string;
  label: string;
  metadata: Record<string, string>;
}) {
  const methods = await stripe<{ data: { id: string }[] }>(
    "GET",
    `/v1/customers/${encodeURIComponent(input.customerId)}/payment_methods?type=card&limit=1`,
  );
  const pm = methods.data[0]?.id;
  if (!pm)
    throw new StripeError(
      "Aucune carte enregistrée : faites un achat pour enregistrer votre carte.",
    );
  const pi = await stripe<{ id: string; status: string; amount_received?: number; amount: number }>(
    "POST",
    "/v1/payment_intents",
    {
      amount: input.amount,
      currency: "eur",
      customer: input.customerId,
      payment_method: pm,
      off_session: true,
      confirm: true,
      description: input.label,
      metadata: input.metadata,
    },
    input.key,
  );
  if (pi.status !== "succeeded")
    throw new StripeError(
      "Le paiement automatique n'a pas abouti (authentification ou carte refusée).",
    );
  return { id: pi.id, amount: pi.amount_received ?? pi.amount };
}

/** Une carte est-elle enregistrée chez Stripe pour ce client ? (null = vérification impossible) */
export async function hasSavedCard(customerId: string): Promise<boolean | null> {
  try {
    const methods = await stripe<{ data: { id: string }[] }>(
      "GET",
      `/v1/customers/${encodeURIComponent(customerId)}/payment_methods?type=card&limit=1`,
    );
    return methods.data.length > 0;
  } catch {
    return null;
  }
}

/** Rachat automatique de commandes vocales (voir chargeOffSession). */
export async function chargeVoiceOffSession(input: {
  customerId: string;
  amount: number;
  orderId: string;
  companyId: string;
  label: string;
}) {
  return chargeOffSession({
    customerId: input.customerId,
    amount: input.amount,
    key: `voice-auto-${input.orderId}`,
    label: input.label,
    metadata: { kind: "voice_credits_auto", order: input.orderId, company_id: input.companyId },
  });
}

/** Achat d'un pack d'un outil IA de LENK Immo (diagnostics, dictées) : paiement unique. */
export async function createToolPackCheckoutSession(input: {
  tool: string;
  pack: string;
  companyId: string;
  customerId: string;
  origin: string;
}) {
  const { toolPackOf } = await import("./ai-tool-packs");
  const def = toolPackOf(input.tool, input.pack);
  if (!def) throw new Error("Pack inconnu.");
  let priceId: string | null = null;
  try {
    const res = await stripe<{ data: { id: string; unit_amount: number | null }[] }>(
      "GET",
      `/v1/prices?active=true&lookup_keys[]=${encodeURIComponent(`lenk_${input.pack}`)}`,
    );
    const price = res.data[0];
    priceId = price && price.unit_amount === def.amount ? price.id : null;
  } catch {
    /* repli sur un prix créé à la volée */
  }
  return stripe<{ id: string; url: string }>("POST", "/v1/checkout/sessions", {
    mode: "payment",
    customer: input.customerId,
    client_reference_id: input.companyId,
    metadata: { kind: "tool_credits", tool: input.tool, pack: input.pack },
    line_items: [
      priceId
        ? { quantity: 1, price: priceId }
        : {
            quantity: 1,
            price_data: {
              currency: "eur",
              unit_amount: def.amount,
              product_data: { name: def.name },
            },
          },
    ],
    invoice_creation: {
      enabled: true,
      invoice_data: {
        footer: FRANCHISE_MENTION,
        metadata: { kind: "tool_credits", tool: input.tool, pack: input.pack },
      },
    },
    custom_text: { submit: { message: FRANCHISE_MENTION } },
    success_url: `${input.origin}/parametres?forfait=ok`,
    cancel_url: `${input.origin}/parametres?forfait=annule`,
    integration_identifier: `lenk-os-${Math.random().toString(36).slice(2, 10)}`,
  });
}

/* ───────── Espace propriétaire : encaissement direct chez l'agence (Connect Standard) et facturation des profils ───────── */

/** Compte Stripe de l'agence (Standard : l'agence est le commerçant, elle reçoit l'argent et gère son tableau de bord). */
export async function createAgencyConnectAccount(input: {
  companyId: string;
  email: string;
  name: string;
}) {
  return stripe<{ id: string }>(
    "POST",
    "/v1/accounts",
    {
      type: "standard",
      country: "FR",
      email: input.email,
      business_profile: { name: input.name },
      metadata: { company_id: input.companyId },
    },
    `connect-account-${input.companyId}`,
  );
}

/** Lien d'ouverture/complément du compte Stripe de l'agence (usage unique, expire vite : à recréer à chaque clic). */
export async function createAgencyAccountLink(input: { account: string; origin: string }) {
  return stripe<{ url: string }>("POST", "/v1/account_links", {
    account: input.account,
    type: "account_onboarding",
    refresh_url: `${input.origin}/biens-geres?stripe=refresh`,
    return_url: `${input.origin}/biens-geres?stripe=retour`,
  });
}

export async function getConnectAccountStatus(
  account: string,
): Promise<{ chargesEnabled: boolean }> {
  const a = await stripe<{ charges_enabled?: boolean }>("GET", `/v1/accounts/${account}`);
  return { chargesEnabled: Boolean(a.charges_enabled) };
}

/** Paiement de l'accès propriétaire : encaissé directement sur le compte de l'agence (charge directe, en-tête Stripe-Account). */
export async function createOwnerAccessCheckout(input: {
  account: string;
  companyId: string;
  ownerName: string;
  userId: string;
  email: string;
  amountCents: number;
  feeCents: number;
  agencyName: string;
  origin: string;
}) {
  return stripe<{ id: string; url: string }>(
    "POST",
    "/v1/checkout/sessions",
    {
      mode: "payment",
      // Part de LENK OS prélevée automatiquement au paiement : l'agence ne peut pas encaisser sans que LENK OS soit payé.
      payment_intent_data: { application_fee_amount: input.feeCents },
      customer_email: input.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: input.amountCents,
            product_data: { name: `${input.agencyName} — accès annuel à l'espace propriétaire` },
          },
        },
      ],
      metadata: {
        kind: "owner_access",
        company_id: input.companyId,
        owner_name: input.ownerName,
        user_id: input.userId,
      },
      success_url: `${input.origin}/espace-proprietaire?paye=1`,
      cancel_url: `${input.origin}/espace-proprietaire`,
    },
    undefined,
    input.account,
  );
}

/** Facture mensuelle de l'agence par LENK OS (profils propriétaires actifs). Idempotente par agence et par mois ; envoyée par Stripe, payable en ligne sous 14 jours. */
export async function billOwnerProfiles(input: {
  companyId: string;
  customerId: string;
  period: string;
  profiles: number;
  amountCents: number;
}): Promise<{ invoiceId: string }> {
  const key = `owner-profiles-${input.companyId}-${input.period}`;
  await stripe(
    "POST",
    "/v1/invoiceitems",
    {
      customer: input.customerId,
      amount: input.amountCents,
      currency: "eur",
      description: `Espace propriétaire — ${input.profiles} profil(s) actif(s), ${input.period.slice(0, 7)}`,
      metadata: { kind: "owner_profiles", company_id: input.companyId, period: input.period },
    },
    `${key}-item`,
  );
  const invoice = await stripe<{ id: string }>(
    "POST",
    "/v1/invoices",
    {
      customer: input.customerId,
      collection_method: "send_invoice",
      days_until_due: 14,
      pending_invoice_items_behavior: "include",
      footer: FRANCHISE_MENTION,
      metadata: { kind: "owner_profiles", company_id: input.companyId, period: input.period },
    },
    `${key}-invoice`,
  );
  await stripe("POST", `/v1/invoices/${invoice.id}/finalize`, {}, `${key}-finalize`);
  await stripe("POST", `/v1/invoices/${invoice.id}/send`, {}, `${key}-send`);
  return { invoiceId: invoice.id };
}

/** État d'une facture envoyée par LENK OS (suivi des impayés des agences). */
export async function getInvoiceStatus(
  invoiceId: string,
): Promise<{ status: string; dueDate: number | null }> {
  const i = await stripe<{ status?: string; due_date?: number | null }>(
    "GET",
    `/v1/invoices/${invoiceId}`,
  );
  return { status: i.status ?? "inconnu", dueDate: i.due_date ?? null };
}

/* ───────── Artisans & Créateurs : encaissement des commandes sur le compte Stripe de l'artisane (Connect Standard) ───────── */

export async function createArtisanAccountLink(input: { account: string; origin: string }) {
  return stripe<{ url: string }>("POST", "/v1/account_links", {
    account: input.account,
    type: "account_onboarding",
    refresh_url: `${input.origin}/parametres?stripe=refresh`,
    return_url: `${input.origin}/parametres?stripe=retour`,
  });
}

/**
 * Paiement par carte d'une commande ou d'une précommande, encaissé par l'artisane.
 * - Connect : `account` = compte connecté, charge directe (en-tête Stripe-Account, clé de la plateforme).
 * - Compte direct : `apiKey` = clé (restreinte de préférence) du compte de l'artisane, sans en-tête Stripe-Account.
 */
export async function createArtisanCheckout(input: {
  account?: string;
  apiKey?: string;
  email: string;
  items: { name: string; amountCents: number; quantity: number }[];
  metadata: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
  /** Apparence (couleurs, police, nom affiché) et texte sous le bouton : facultatifs. */
  branding?: Record<string, string>;
  submitText?: string;
}) {
  if (!input.account && !input.apiKey) throw new StripeError("Aucun compte Stripe pour encaisser.");
  return stripe<{ id: string; url: string }>(
    "POST",
    "/v1/checkout/sessions",
    {
      mode: "payment",
      customer_email: input.email || undefined,
      locale: "fr",
      line_items: input.items.map((i) => ({
        quantity: i.quantity,
        price_data: { currency: "eur", unit_amount: i.amountCents, product_data: { name: i.name } },
      })),
      metadata: input.metadata,
      // receipt_email : Stripe envoie le reçu à la cliente (en mode réel).
      payment_intent_data: { metadata: input.metadata, receipt_email: input.email || undefined },
      ...(input.branding && Object.keys(input.branding).length
        ? { branding_settings: input.branding }
        : {}),
      ...(input.submitText ? { custom_text: { submit: { message: input.submitText } } } : {}),
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    },
    undefined,
    input.apiKey ? undefined : input.account,
    input.apiKey,
  );
}

/**
 * Compte direct : vérifie que la clé de l'artisane fonctionne et dit si le compte peut encaisser.
 * Une clé restreinte n'a pas toujours le droit de lire /v1/account : on se rabat alors sur la lecture
 * des sessions Checkout (droit indispensable de toute façon) et on considère le compte prêt.
 */
export async function getDirectAccountStatus(
  apiKey: string,
): Promise<{ accountId: string | null; chargesEnabled: boolean; livemode: boolean }> {
  const livemode = /^(rk|sk)_live_/.test(apiKey);
  try {
    const a = await stripe<{ id?: string; charges_enabled?: boolean }>(
      "GET",
      "/v1/account",
      undefined,
      undefined,
      undefined,
      apiKey,
    );
    return { accountId: a.id ?? null, chargesEnabled: Boolean(a.charges_enabled), livemode };
  } catch {
    await stripe("GET", "/v1/checkout/sessions?limit=1", undefined, undefined, undefined, apiKey);
    return { accountId: null, chargesEnabled: true, livemode };
  }
}
