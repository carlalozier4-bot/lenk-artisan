/**
 * Artisans & Créateurs — mode « compte direct » de Stripe.
 *
 * L'artisane a déjà son propre compte Stripe : plutôt que de lui faire ouvrir un second compte via Connect,
 * le logiciel encaisse avec une clé de SON compte (clé restreinte rk_live_… de préférence), saisie par elle
 * dans les variables Netlify (jamais en base, jamais dans le code) :
 *   STRIPE_DIRECT_COMPANY_ID      identifiant LENK de l'entreprise concernée (une seule entreprise par clé)
 *   STRIPE_DIRECT_KEY             clé du compte Stripe de l'artisane (droit d'écriture « Checkout Sessions »)
 *   STRIPE_DIRECT_WEBHOOK_SECRET  secret whsec_… de l'endpoint classique /api/stripe-direct-webhook de ce compte
 *   STRIPE_DIRECT_MODE            « test » pour essayer avec STRIPE_DIRECT_TEST_KEY / STRIPE_DIRECT_TEST_WEBHOOK_SECRET
 * Le paiement est créé sans en-tête Stripe-Account ; le webhook est un endpoint ordinaire du compte (pas Connect).
 */

export type DirectConfig = { key: string; webhookSecret: string; mode: "live" | "test" };
type Env = Record<string, string | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Interrupteur STRIPE_DIRECT_MODE : « test » → STRIPE_DIRECT_TEST_KEY + STRIPE_DIRECT_TEST_WEBHOOK_SECRET
 * (clé rk_test_/sk_test_ obligatoire) ; toute autre valeur → mode réel, clé rk_live_/sk_live_ obligatoire.
 * Ainsi une clé de test ne peut jamais servir en « réel », ni l'inverse.
 */
export function directMode(env: Env): "live" | "test" {
  return (env["STRIPE_DIRECT_MODE"] ?? "").trim().toLowerCase() === "test" ? "test" : "live";
}
const names = (mode: "live" | "test") =>
  mode === "test"
    ? { key: "STRIPE_DIRECT_TEST_KEY", secret: "STRIPE_DIRECT_TEST_WEBHOOK_SECRET" }
    : { key: "STRIPE_DIRECT_KEY", secret: "STRIPE_DIRECT_WEBHOOK_SECRET" };
const keyOk = (key: string, mode: "live" | "test") =>
  new RegExp(`^(rk|sk)_${mode}_[A-Za-z0-9]+$`).test(key);

/** Configuration du mode direct pour cette entreprise, ou null si elle n'est pas concernée ou incomplète. */
export function directConfig(env: Env, companyId: string): DirectConfig | null {
  const company = (env["STRIPE_DIRECT_COMPANY_ID"] ?? "").trim().toLowerCase();
  const mode = directMode(env);
  const n = names(mode);
  const key = (env[n.key] ?? "").trim();
  const webhookSecret = (env[n.secret] ?? "").trim();
  if (!UUID.test(company) || company !== companyId.trim().toLowerCase()) return null;
  if (!keyOk(key, mode) || !webhookSecret.startsWith("whsec_")) return null;
  return { key, webhookSecret, mode };
}

/** Ce qui manque pour activer le mode direct (affiché à l'artisane, sans jamais montrer de valeur). */
export function directMissing(env: Env, companyId: string): string[] {
  const out: string[] = [];
  const mode = directMode(env);
  const n = names(mode);
  const company = (env["STRIPE_DIRECT_COMPANY_ID"] ?? "").trim().toLowerCase();
  if (company !== companyId.trim().toLowerCase()) out.push("STRIPE_DIRECT_COMPANY_ID");
  if (!keyOk((env[n.key] ?? "").trim(), mode)) out.push(n.key);
  if (!(env[n.secret] ?? "").trim().startsWith("whsec_")) out.push(n.secret);
  return out;
}

/** Le mode direct a-t-il été lancé pour cette entreprise (au moins la variable d'entreprise posée) ? */
export function directRequested(env: Env, companyId: string): boolean {
  return (
    (env["STRIPE_DIRECT_COMPANY_ID"] ?? "").trim().toLowerCase() === companyId.trim().toLowerCase()
  );
}

export type CheckoutItem = { name: string; amountCents: number; quantity: number };
export const SHIPPING_LABEL = "Envoi Mondial Relay (Point Relais)";

/**
 * Lignes du paiement d'une précommande : le coffret, chaque accessoire, puis les frais d'envoi
 * UNE seule fois par commande, quel que soit le nombre de coffrets ou d'accessoires.
 */
export function preorderItems(input: {
  product: { name: string; priceTtc: number };
  quantity: number;
  accessories: { name: string; priceTtc: number }[];
  shippingTtc: number;
}): { items: CheckoutItem[]; shippingCents: number } {
  const cents = (v: number) => Math.round(Number(v || 0) * 100);
  const items: CheckoutItem[] = [
    {
      name: input.product.name,
      amountCents: cents(input.product.priceTtc),
      quantity: Math.max(1, Math.floor(input.quantity || 1)),
    },
  ];
  for (const a of input.accessories)
    if (cents(a.priceTtc) > 0)
      items.push({ name: a.name, amountCents: cents(a.priceTtc), quantity: 1 });
  const shippingCents = Math.max(0, cents(input.shippingTtc));
  if (shippingCents > 0)
    items.push({ name: SHIPPING_LABEL, amountCents: shippingCents, quantity: 1 });
  return { items, shippingCents };
}

export const itemsTotalCents = (items: CheckoutItem[]) =>
  items.reduce((t, i) => t + i.amountCents * i.quantity, 0);

/* ───────── Apparence de la page de paiement Stripe ───────── */

const FONTS = new Set([
  "be_vietnam_pro",
  "bitter",
  "chakra_petch",
  "default",
  "hahmlet",
  "inconsolata",
  "inter",
  "lato",
  "lora",
  "m_plus_1_code",
  "montserrat",
  "noto_sans",
  "noto_sans_jp",
  "noto_serif",
  "nunito",
  "open_sans",
  "pridi",
  "pt_sans",
  "pt_serif",
  "raleway",
  "roboto",
  "roboto_slab",
  "source_sans_pro",
  "titillium_web",
  "ubuntu_mono",
  "zen_maru_gothic",
]);
const BORDERS = new Set(["pill", "rectangular", "rounded"]);
const HEX = /^#[0-9a-f]{6}$/i;

export type CheckoutBranding = {
  display_name?: string;
  background_color?: string;
  button_color?: string;
  font_family?: string;
  border_style?: string;
};

/**
 * STRIPE_DIRECT_BRANDING = « fond,bouton,police,bords », ex. « #140B0C,#D4AF6A,raleway,pill ».
 * Toute valeur invalide est ignorée (jamais d'échec du paiement à cause de l'apparence).
 */
export function checkoutBranding(env: Env, displayName: string): CheckoutBranding {
  const [bg, btn, font, border] = (env["STRIPE_DIRECT_BRANDING"] ?? "")
    .split(",")
    .map((x) => x.trim());
  const out: CheckoutBranding = {};
  const name = displayName.trim().slice(0, 100);
  if (name) out.display_name = name;
  if (bg && HEX.test(bg)) out.background_color = bg;
  if (btn && HEX.test(btn)) out.button_color = btn;
  if (font && FONTS.has(font.toLowerCase())) out.font_family = font.toLowerCase();
  if (border && BORDERS.has(border.toLowerCase())) out.border_style = border.toLowerCase();
  return out;
}

/** Petit texte sous le bouton de paiement (tutoiement, sans promesse de délai). */
export const CHECKOUT_SUBMIT_TEXT =
  "Ton coffret est fait main et voyage en Point Relais Mondial Relay. Un reçu t'est envoyé par e-mail dès le paiement validé.";
