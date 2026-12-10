/**
 * LENK OS Artisans & Créateurs : description des modules (champs, listes) et calculs purs,
 * calqués sur le classeur « Petit théâtre de cire - Gestion (LENK OS) » et ses scripts.
 * Partagé entre le serveur et l'écran. Les chiffres (stock, coût, marge, CA, URSSAF) viennent des vues de la base.
 */

export type ArtTable =
  | "art_customers"
  | "art_products"
  | "art_materials"
  | "art_recipe_lines"
  | "art_stock_moves"
  | "art_batches"
  | "art_quality_tests"
  | "art_labels"
  | "art_sds"
  | "art_orders"
  | "art_reservations"
  | "art_quote_requests"
  | "art_expenses"
  | "art_fixed_costs"
  | "art_posts"
  | "art_followers"
  | "art_ads"
  | "art_tasks"
  | "art_milestones"
  | "art_documents"
  | "art_pieces"
  | "art_withdrawals";

export const ART_TABLES: readonly ArtTable[] = [
  "art_customers",
  "art_products",
  "art_materials",
  "art_recipe_lines",
  "art_stock_moves",
  "art_batches",
  "art_quality_tests",
  "art_labels",
  "art_sds",
  "art_orders",
  "art_reservations",
  "art_quote_requests",
  "art_expenses",
  "art_fixed_costs",
  "art_posts",
  "art_followers",
  "art_ads",
  "art_tasks",
  "art_milestones",
  "art_documents",
  "art_pieces",
  "art_withdrawals",
];
export const isArtTable = (v: unknown): v is ArtTable =>
  typeof v === "string" && (ART_TABLES as readonly string[]).includes(v);

/** Vues calculées par la base (lecture seule). */
export type ArtView =
  | "art_material_stock"
  | "art_product_overview"
  | "art_customer_stats"
  | "art_receipts_book"
  | "art_monthly";
export const ART_VIEWS: readonly ArtView[] = [
  "art_material_stock",
  "art_product_overview",
  "art_customer_stats",
  "art_receipts_book",
  "art_monthly",
];
export const isArtView = (v: unknown): v is ArtView =>
  typeof v === "string" && (ART_VIEWS as readonly string[]).includes(v);

export type ArtCell = string | number | boolean | null;
export type ArtKey =
  | "stripe_session_id"
  | "terms"
  | "sent_on"
  | "deposit_pct"
  | "shipping"
  | "valid_until"
  | "issued_on"
  | "source_document_id"
  | "quote_request_id"
  | "lines"
  | "maker_address"
  | "maker_name"
  | "margin_free_shipping"
  | "units_for_goal"
  | "net_weight_g"
  | "lot"
  | "sds_id"
  | "piece_kind"
  | "piece"
  | "source_file"
  | "classification"
  | "contains"
  | "euh208"
  | "rate"
  | "scent"
  | "code"
  | "_mailed"
  | "accessories"
  | "acre"
  | "acre_rate"
  | "active"
  | "address"
  | "alert_threshold"
  | "allergens"
  | "amount"
  | "amount_ttc"
  | "auto_invoice"
  | "auto_reminders"
  | "available"
  | "batch_id"
  | "black_smoke"
  | "bookable"
  | "booked"
  | "bought"
  | "budget"
  | "caption"
  | "category"
  | "cfp_rate"
  | "channel"
  | "checked_on"
  | "city"
  | "clicks"
  | "cma_rate"
  | "comments"
  | "company_id"
  | "components"
  | "cost_per_order"
  | "created_at"
  | "ctr"
  | "customer"
  | "customer_id"
  | "decision"
  | "declare_before"
  | "declared_on"
  | "deposit_received"
  | "description"
  | "diameter_cm"
  | "discount"
  | "done_on"
  | "dripping"
  | "due_on"
  | "email"
  | "ends_on"
  | "engagement"
  | "expenses"
  | "first_contact_on"
  | "first_name"
  | "flame_cm"
  | "followers_gained"
  | "form"
  | "format"
  | "frequency"
  | "gift_for"
  | "hazard_statements"
  | "hook"
  | "hours"
  | "id"
  | "idea"
  | "impressions"
  | "instagram"
  | "invoice_footer"
  | "invoice_number"
  | "invoice_sent_on"
  | "kind"
  | "label"
  | "last_name"
  | "last_order_on"
  | "launch_stock"
  | "likes"
  | "limited_edition"
  | "link"
  | "low"
  | "made_on"
  | "main_scent"
  | "margin_rate"
  | "material_id"
  | "melt_pool_cm"
  | "message"
  | "micro_ceiling"
  | "missing_prices"
  | "month"
  | "monthly"
  | "monthly_net_goal"
  | "morning_summary"
  | "moved_on"
  | "mushrooming"
  | "name"
  | "nature"
  | "net_margin"
  | "network"
  | "note"
  | "noted_on"
  | "notes"
  | "notify_email"
  | "objective"
  | "occasion"
  | "on_sale"
  | "opening_balance"
  | "opening_balance_on"
  | "order_id"
  | "order_ref"
  | "ordered_on"
  | "orders"
  | "paid"
  | "paid_on"
  | "paid_total"
  | "part"
  | "payment_link"
  | "payment_method"
  | "payment_provider"
  | "payment_status"
  | "phone"
  | "pictograms"
  | "pieces"
  | "planned_at"
  | "planned_on"
  | "platform"
  | "precautionary_statements"
  | "price_ttc"
  | "priority"
  | "product_id"
  | "public_enabled"
  | "public_slug"
  | "quantity"
  | "quote_amount"
  | "ready"
  | "reason"
  | "receipt_filed"
  | "receipt_url"
  | "ref"
  | "remaining"
  | "request"
  | "reservation_id"
  | "revenue"
  | "roas"
  | "safety_ok"
  | "sales_start_on"
  | "saves"
  | "scent_cold"
  | "scent_hot"
  | "sds_ref"
  | "shares"
  | "shipped_on"
  | "shipping_billed"
  | "shipping_cost"
  | "shipping_real"
  | "signal_word"
  | "since_on"
  | "slug"
  | "sold"
  | "source"
  | "spent"
  | "spent_on"
  | "start_budget"
  | "starts_on"
  | "status"
  | "stock_alert"
  | "stock_deducted_on"
  | "supplier"
  | "supplier_invoice"
  | "supplier_sds"
  | "tagline"
  | "target_units"
  | "tested_on"
  | "tiktok"
  | "tooling_share"
  | "title"
  | "total_ttc"
  | "tracking"
  | "trade_name"
  | "ufi"
  | "unit"
  | "unit_cost"
  | "unit_price"
  | "units"
  | "updated_at"
  | "urssaf_due"
  | "urssaf_rate"
  | "used"
  | "vat_mention"
  | "views"
  | "vl"
  | "vl_rate"
  | "scent_rate"
  | "color"
  | "per_box"
  | "mold_volume_ml"
  | "mold"
  | "weight_g"
  | "last_reminder_on"
  | "reminder_count"
  | "items"
  | "received_on"
  | "ack_sent_at"
  | "refunded_on"
  | "return_state"
  | "deduction"
  | "credit_document_id"
  | "purchase_cost"
  | "label_image_url"
  | "file_url"
  | "wick"
  | "wished_on";
export type ArtRow = { id: string } & Partial<Record<ArtKey, ArtCell>>;
/** Lecture d'une colonne par son nom (clé dynamique). */
export const acol = (r: ArtRow | null | undefined, key: string): ArtCell | undefined =>
  r ? (r as unknown as Record<string, ArtCell>)[key] : undefined;

export type ArtFieldKind =
  | "text"
  | "textarea"
  | "number"
  | "decimal"
  | "money"
  | "percent"
  | "date"
  | "time"
  | "select"
  | "ref"
  | "bool"
  | "score";
export type ArtField = {
  key: string;
  label: string;
  kind: ArtFieldKind;
  options?: readonly string[];
  ref?: { table: ArtTable; label: (r: ArtRow) => string };
  required?: boolean;
  hint?: string;
};

/* ---------- Listes ---------- */

export const PRODUCT_KINDS = ["Coffret", "Produit", "Accessoire", "Sur mesure"] as const;
export const MATERIAL_CATEGORIES = [
  "Cire",
  "Parfum",
  "Mèche",
  "Colorant",
  "Inclusion / décor",
  "Contenant / moule",
  "Emballage",
  "Étiquette / carte",
  "Huile / beurre",
  "Métal / apprêt",
  "Tissu / fil",
  "Argile / émail",
  "Autre",
] as const;
export const UNITS = ["g", "kg", "ml", "L", "cm", "m", "pièce"] as const;
export const MOVE_KINDS = ["Entrée", "Sortie", "Ajustement +", "Ajustement -"] as const;
export const RECIPE_PARTS = [
  "Pièce principale",
  "Bougie",
  "Fondants",
  "Accessoire",
  "Emballage",
  "Finition",
] as const;
export const CHANNELS = [
  "Instagram",
  "TikTok",
  "Site",
  "Formulaire",
  "Bouche-à-oreille",
  "Marché / salon",
  "Boutique partenaire",
  "Etsy",
  "Autre",
] as const;
export const CUSTOMER_STATUSES = ["Prospect", "Cliente", "Fidèle", "Inactive"] as const;
export const PAYMENT_STATUSES = ["En attente", "Payé", "Remboursé", "Annulée"] as const;
export const PAYMENT_METHODS = [
  "Carte bancaire",
  "Lien de paiement",
  "Virement",
  "PayPal",
  "Espèces",
  "Chèque",
  "Autre",
] as const;
export const ORDER_STATUSES = [
  "À préparer",
  "Prête",
  "Expédiée",
  "Remise en main propre",
  "Livrée",
  "Annulée",
] as const;
export const RESERVATION_KINDS = ["Précommande", "Liste d'attente"] as const;
export const RESERVATION_STATUSES = [
  "Nouvelle",
  "Lien de paiement envoyé",
  "Payée",
  "Transformée en commande",
  "Annulée",
] as const;
export const QUOTE_STATUSES = [
  "Nouvelle",
  "En discussion",
  "Devis envoyé",
  "Acompte reçu",
  "Acceptée",
  "Refusée",
  "Annulée",
] as const;
export const EXPENSE_CATEGORIES = [
  "Matières premières",
  "Emballages",
  "Matériel & moules",
  "Frais de port",
  "Publicité",
  "Abonnements & logiciels",
  "Assurance",
  "Frais bancaires",
  "Formation",
  "Autre",
] as const;
export const FREQUENCIES = ["Mensuelle", "Trimestrielle", "Semestrielle", "Annuelle"] as const;
export const NETWORKS = [
  "Instagram et TikTok",
  "Instagram",
  "TikTok",
  "Facebook",
  "Pinterest",
] as const;
export const POST_FORMATS = ["Reel / vidéo", "Carrousel", "Photo", "Story", "Live"] as const;
export const POST_STATUSES = [
  "Idée",
  "À tourner",
  "À monter",
  "Prête",
  "Publiée",
  "Annulée",
] as const;
export const AD_PLATFORMS = [
  "Instagram / Facebook (Meta)",
  "TikTok",
  "Pinterest",
  "Google",
] as const;
export const AD_OBJECTIVES = ["Ventes", "Trafic", "Notoriété", "Abonnés", "Messages"] as const;
export const AD_STATUSES = ["Idée", "Prête", "En cours", "Terminée", "Arrêtée"] as const;
export const TASK_PRIORITIES = ["Haute", "Normale", "Basse"] as const;
export const TASK_STATUSES = ["À faire", "En cours", "Fait", "Abandonné"] as const;
export const TASK_CATEGORIES = [
  "Légal",
  "Fabrication",
  "Achats",
  "Ventes",
  "Communication",
  "Administratif",
  "Autre",
] as const;
export const TEST_DECISIONS = [
  "Mèche validée",
  "Mèche plus grosse",
  "Mèche plus petite",
  "Changer de parfum ou de dosage",
  "Refaire un essai",
] as const;
export const DOC_STATUSES: Record<"Devis" | "Facture" | "Avoir", readonly string[]> = {
  Devis: ["Brouillon", "Envoyé", "Accepté", "Refusé", "Annulée"],
  Facture: ["Brouillon", "Émise", "Payée", "Annulée"],
  Avoir: ["Brouillon", "Émise", "Payée", "Annulée"],
};
export type DocLine = { label: string; qty: number; unit_price: number };
/** Total TTC d'un devis ou d'une facture (même calcul que la base). */
export function docTotal(lines: readonly DocLine[], discount = 0, shipping = 0): number {
  const sum = lines.reduce((a, l) => a + Math.round((Number(l.qty) || 0) * (Number(l.unit_price) || 0) * 100) / 100, 0);
  return Math.max(Math.round((sum - (Number(discount) || 0) + (Number(shipping) || 0)) * 100) / 100, 0);
}

/* ---------- Dictée vocale : du texte dicté aux champs ---------- */
const NUMBERS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, cent: 100 };
const norm = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const toNumber = (w: string): number | null => {
  const x = w.replace(",", ".");
  if (/^\d+(\.\d+)?$/.test(x)) return Number(x);
  return NUMBERS[norm(w)] ?? null;
};
/** « Camille Martin, camille point martin arobase gmail point com, 06 12 34 56 78, Lyon » → fiche cliente. */
export function parseVoiceCustomer(text: string): { first_name: string; last_name: string; email: string; phone: string; city: string } {
  let t = ` ${text} `;
  const emailSpoken = t
    .replace(/\s+arobase\s+/gi, "@")
    .replace(/\s+at\s+/gi, "@")
    .replace(/(\S)\s+point\s+(?=\S)/gi, "$1.")
    .replace(/\s+tiret\s+/gi, "-");
  const email = (emailSpoken.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) ?? [""])[0].toLowerCase();
  if (email) t = emailSpoken.replace(email, " ");
  const phoneM = t.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/);
  const phone = phoneM ? phoneM[0].replace(/[\s.-]/g, "") : "";
  if (phoneM) t = t.replace(phoneM[0], " ");
  const cityM = t.match(/\b(?:à|a|habite à|ville)\s+([A-ZÀ-Ý][\w'-]+(?:[\s-][A-ZÀ-Ý][\w'-]+)*)/);
  const city = cityM ? cityM[1]! : "";
  if (cityM) t = t.replace(cityM[0], " ");
  const words = t.replace(/[,;:.!?]/g, " ").split(/\s+/).filter((w) => /^[A-Za-zÀ-ÿ'-]{2,}$/.test(w) && !/^(cliente?|nouvelle?|madame|monsieur|mme|m|son|sa|mail|e-mail|email|telephone|téléphone|numero|numéro|et|de|la|le|est)$/i.test(w));
  const cap = (w = "") => w.charAt(0).toUpperCase() + w.slice(1);
  return { first_name: cap(words[0]), last_name: words.slice(1, 3).map(cap).join(" "), email, phone, city };
}
/** « 2 Rideau rouge pour Camille Martin » → produit, quantité, cliente (parmi celles connues). */
export function parseVoiceOrder(text: string, products: readonly ArtRow[], customers: readonly ArtRow[]): { product_id: string | null; quantity: number; customer_id: string | null } {
  const t = norm(text);
  const prod = [...products].sort((a, b) => s(b.name).length - s(a.name).length).find((p) => t.includes(norm(s(p.name))) || (s(p.ref).length >= 2 && new RegExp(`\\b${norm(s(p.ref))}\\b`).test(t)));
  let quantity = 1;
  if (prod) {
    const before = t.slice(0, t.indexOf(norm(s(prod.name))) >= 0 ? t.indexOf(norm(s(prod.name))) : t.length).trim().split(/\s+/);
    for (let i = before.length - 1; i >= Math.max(0, before.length - 3); i--) {
      const n = toNumber(before[i] ?? "");
      if (n !== null && n > 0 && n < 1000) { quantity = Math.round(n); break; }
    }
  }
  const cust = customers.find((c) => {
    const full = norm(`${s(c.first_name)} ${s(c.last_name)}`.trim());
    return (full.length > 2 && t.includes(full)) || (s(c.email) && t.includes(norm(s(c.email))));
  }) ?? customers.find((c) => s(c.first_name).length > 2 && t.includes(norm(s(c.first_name))));
  return { product_id: prod?.id ?? null, quantity, customer_id: cust?.id ?? null };
}
/** « 40 bougies mariage à 12 euros, livraison 15 euros » → lignes de devis. */
export function parseVoiceLines(text: string): DocLine[] {
  return text
    .split(/,(?!\d)|[;\n]|\bpuis\b|\bet aussi\b/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const price = part.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?)/i);
      const unit_price = price ? Number(price[1]!.replace(",", ".")) : 0;
      let rest = price ? part.replace(price[0], "") : part;
      rest = rest.replace(/(^|\s)(?:à|a|pour|au prix de|chacune?|l'unité|piece|pièce)(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim();
      const first = rest.split(" ")[0] ?? "";
      const n = toNumber(first);
      const qty = n !== null && n > 0 ? n : 1;
      const label = (n !== null ? rest.slice(first.length) : rest).trim();
      return { label: label ? label.charAt(0).toUpperCase() + label.slice(1) : "", qty, unit_price };
    })
    .filter((l) => l.label);
}

export const SIGNAL_WORDS = ["Attention", "Danger"] as const;
export const LABEL_KINDS = ["Bougie", "Fondant", "Autre"] as const;

/* ---------- Libellés des lignes liées ---------- */
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
export const productLabel = (r: ArtRow) => `${s(r.ref)} · ${s(r.name)}`;
export const materialLabel = (r: ArtRow) => `${s(r.ref)} · ${s(r.name)} (${s(r.unit)})`;
export const customerLabel = (r: ArtRow) =>
  `${[s(r.first_name), s(r.last_name)].filter(Boolean).join(" ") || s(r.email)}${r.ref ? ` · ${s(r.ref)}` : ""}`;
export const batchLabel = (r: ArtRow) => s(r.ref);
export const sdsLabel = (r: ArtRow) => `${s(r.code)} · ${s(r.scent)} ${s(r.rate)}`;

const PRODUCT = { table: "art_products" as const, label: productLabel };
const MATERIAL = { table: "art_materials" as const, label: materialLabel };
const CUSTOMER = { table: "art_customers" as const, label: customerLabel };
const BATCH = { table: "art_batches" as const, label: batchLabel };
const SDS = { table: "art_sds" as const, label: sdsLabel };

/* ---------- Champs des formulaires ---------- */
export const ART_FIELDS: Record<ArtTable, ArtField[]> = {
  art_customers: [
    { key: "first_name", label: "Prénom", kind: "text", required: true },
    { key: "last_name", label: "Nom", kind: "text" },
    { key: "email", label: "E-mail", kind: "text", hint: "Sert à envoyer les factures" },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "address", label: "Adresse postale", kind: "text" },
    { key: "city", label: "Code postal et ville", kind: "text" },
    { key: "channel", label: "Canal d'arrivée", kind: "select", options: CHANNELS },
    { key: "status", label: "Statut", kind: "select", options: CUSTOMER_STATUSES, required: true },
    { key: "first_contact_on", label: "Date du 1er contact", kind: "date" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_products: [
    { key: "ref", label: "Réf", kind: "text", required: true, hint: "Code court, ex. RR, ZE" },
    { key: "name", label: "Nom", kind: "text", required: true },
    { key: "kind", label: "Type", kind: "select", options: PRODUCT_KINDS, required: true },
    {
      key: "slug",
      label: "Identifiant pour le site",
      kind: "text",
      hint: "Minuscules et tirets, ex. rideau-rouge. Vide : la réf est utilisée",
    },
    { key: "form", label: "Forme / moule", kind: "text" },
    { key: "main_scent", label: "Parfum ou matière principale", kind: "text" },
    {
      key: "components",
      label: "Autres pièces",
      kind: "textarea",
      hint: "Ex. fondants : 2 parfums distincts de la bougie",
    },
    {
      key: "launch_stock",
      label: "Stock prévu au lancement",
      kind: "number",
      hint: "Nombre maximum de précommandes acceptées par le site",
    },
    { key: "price_ttc", label: "Prix de vente TTC (€)", kind: "money" },
    {
      key: "purchase_cost",
      label: "Prix d'achat unitaire (€)",
      kind: "money",
      hint: "Pour ce que vous achetez et revendez tel quel (brûle-parfum, éteignoir…). Ajouté au coût de revient",
    },
    {
      key: "tooling_share",
      label: "Part des moules et du matériel (€ par exemplaire)",
      kind: "money",
      hint: "Ex. 48,83 € de moules ÷ 15 coffrets = 3,26 €. Ajoutée au coût de revient",
    },
    { key: "payment_link", label: "Lien de paiement (1 exemplaire)", kind: "text" },
    { key: "limited_edition", label: "Édition limitée", kind: "bool" },
    { key: "on_sale", label: "En vente (formulaire et site)", kind: "bool" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_materials: [
    { key: "ref", label: "Réf matière", kind: "text", required: true, hint: "Ex. CIRE, PARF-ROSE" },
    { key: "name", label: "Matière", kind: "text", required: true },
    {
      key: "category",
      label: "Catégorie",
      kind: "select",
      options: MATERIAL_CATEGORIES,
      required: true,
    },
    { key: "supplier", label: "Fournisseur", kind: "text" },
    { key: "unit", label: "Unité", kind: "select", options: UNITS, required: true },
    {
      key: "alert_threshold",
      label: "Seuil d'alerte",
      kind: "decimal",
      hint: "Alerte « à racheter » quand le stock descend à ce niveau",
    },
    { key: "sds_ref", label: "Fiche de données de sécurité", kind: "text" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_recipe_lines: [
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT, required: true },
    { key: "material_id", label: "Matière", kind: "ref", ref: MATERIAL, required: true },
    { key: "part", label: "Partie", kind: "select", options: RECIPE_PARTS, required: true },
    {
      key: "quantity",
      label: "Quantité par exemplaire",
      kind: "decimal",
      required: true,
      hint: "Dans l'unité de la matière (g, ml, unité…). Le calculateur de coulée la remplit pour vous",
    },
    { key: "notes", label: "Notes", kind: "text" },
  ],
  art_stock_moves: [
    { key: "moved_on", label: "Date", kind: "date", required: true },
    { key: "material_id", label: "Matière", kind: "ref", ref: MATERIAL, required: true },
    { key: "kind", label: "Type", kind: "select", options: MOVE_KINDS, required: true },
    { key: "quantity", label: "Quantité", kind: "decimal", required: true },
    {
      key: "paid",
      label: "Payé (€, entrées)",
      kind: "money",
      hint: "Port et remise compris : sert au coût moyen de la matière",
    },
    { key: "reason", label: "Motif / n° de commande fournisseur", kind: "text" },
  ],
  art_batches: [
    { key: "made_on", label: "Date de fabrication", kind: "date", required: true },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT, required: true },
    { key: "units", label: "Exemplaires fabriqués", kind: "number", required: true },
    { key: "scent_cold", label: "Odeur à froid (1 à 5)", kind: "score" },
    { key: "scent_hot", label: "Odeur allumée (1 à 5)", kind: "score" },
    { key: "safety_ok", label: "Flamme, chaleur, fumée OK", kind: "bool" },
    {
      key: "ready",
      label: "Prêt à vendre",
      kind: "bool",
      hint: "Coché : les matières de la recette sont retirées du stock, une seule fois",
    },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  art_quality_tests: [
    { key: "tested_on", label: "Date de l'essai", kind: "date", required: true },
    { key: "batch_id", label: "N° de lot", kind: "ref", ref: BATCH },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT },
    { key: "wick", label: "Mèche (réf)", kind: "text" },
    { key: "diameter_cm", label: "Diamètre (cm)", kind: "decimal" },
    { key: "hours", label: "Durée de l'essai (h)", kind: "decimal" },
    { key: "melt_pool_cm", label: "Largeur de cire fondue (cm)", kind: "decimal" },
    { key: "flame_cm", label: "Hauteur de flamme (cm)", kind: "decimal" },
    { key: "black_smoke", label: "Fumée noire", kind: "bool" },
    { key: "mushrooming", label: "Champignon sur la mèche", kind: "bool" },
    { key: "dripping", label: "Cire qui coule sur les côtés", kind: "bool" },
    { key: "scent_cold", label: "Odeur à froid (1 à 5)", kind: "score" },
    { key: "scent_hot", label: "Odeur allumée (1 à 5)", kind: "score" },
    { key: "decision", label: "Décision", kind: "select", options: TEST_DECISIONS },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  art_labels: [
    {
      key: "piece",
      label: "Pièce étiquetée",
      kind: "text",
      required: true,
      hint: "Ex. Bougie Rideau rouge, Fondant Zeste : gingembre",
    },
    {
      key: "piece_kind",
      label: "Type",
      kind: "select",
      options: LABEL_KINDS,
      required: true,
      hint: "Choisit les consignes d'utilisation (bougie ou fondant)",
    },
    { key: "product_id", label: "Produit du catalogue", kind: "ref", ref: PRODUCT },
    {
      key: "sds_id",
      label: "Fiche de sécurité utilisée",
      kind: "ref",
      ref: SDS,
      hint: "Le parfum au taux réellement utilisé : le texte de l'étiquette se prépare tout seul",
    },
    { key: "lot", label: "N° de lot", kind: "text" },
    { key: "net_weight_g", label: "Poids net (g)", kind: "decimal" },
    {
      key: "ufi",
      label: "Code UFI",
      kind: "text",
      hint: "Obligatoire si la fiche porte un pictogramme de danger pour la santé",
    },
    { key: "checked_on", label: "Relue le (avec la fiche du fournisseur)", kind: "date" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_sds: [
    {
      key: "code",
      label: "ID de la fiche",
      kind: "text",
      required: true,
      hint: "Ex. ROSE-DAMOUR-10 (parfum + taux)",
    },
    { key: "scent", label: "Parfum", kind: "text", required: true },
    { key: "rate", label: "Taux dans la cire", kind: "text", hint: "Ex. 10 %" },
    { key: "supplier", label: "Fournisseur", kind: "text" },
    { key: "material_id", label: "Matière du stock", kind: "ref", ref: MATERIAL },
    { key: "pictograms", label: "Pictogrammes", kind: "text", hint: "Ex. GHS07 GHS09, ou Aucun" },
    { key: "signal_word", label: "Mention d'avertissement", kind: "select", options: SIGNAL_WORDS },
    { key: "hazard_statements", label: "Mentions de danger (H)", kind: "textarea" },
    { key: "precautionary_statements", label: "Conseils de prudence (P)", kind: "textarea" },
    { key: "euh208", label: "Allergènes (EUH208)", kind: "textarea" },
    { key: "contains", label: "Substances à nommer (« Contient »)", kind: "textarea" },
    { key: "classification", label: "Classement", kind: "text" },
    { key: "source_file", label: "Fiche source (fournisseur)", kind: "text" },
    { key: "label_image_url", label: "Image de l'étiquette (lien Google Drive)", kind: "text", hint: "Lien « Partager » du fichier Etiquette-….png" },
    { key: "file_url", label: "Fiche de sécurité (lien Google Drive)", kind: "text" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_orders: [
    { key: "ordered_on", label: "Date", kind: "date", required: true },
    { key: "customer_id", label: "Cliente", kind: "ref", ref: CUSTOMER, required: true },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT, required: true },
    { key: "quantity", label: "Quantité", kind: "number", required: true },
    {
      key: "unit_price",
      label: "Prix unitaire TTC (€)",
      kind: "money",
      hint: "Vide : prix du catalogue",
    },
    { key: "discount", label: "Remise (€)", kind: "money" },
    { key: "shipping_billed", label: "Port facturé (€)", kind: "money" },
    { key: "accessories", label: "Accessoires ajoutés", kind: "text" },
    {
      key: "payment_status",
      label: "Paiement",
      kind: "select",
      options: PAYMENT_STATUSES,
      required: true,
      hint: "« Payé » : date d'encaissement et n° de facture attribués tout seuls",
    },
    { key: "paid_on", label: "Date d'encaissement", kind: "date" },
    { key: "payment_method", label: "Moyen de paiement", kind: "select", options: PAYMENT_METHODS },
    { key: "channel", label: "Canal de vente", kind: "select", options: CHANNELS },
    { key: "status", label: "Statut", kind: "select", options: ORDER_STATUSES, required: true },
    { key: "shipped_on", label: "Date d'expédition", kind: "date" },
    { key: "tracking", label: "N° de suivi", kind: "text" },
    { key: "shipping_real", label: "Port réel payé (€)", kind: "money" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_reservations: [
    { key: "kind", label: "Type", kind: "select", options: RESERVATION_KINDS, required: true },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT, required: true },
    { key: "quantity", label: "Quantité", kind: "number" },
    { key: "first_name", label: "Prénom", kind: "text", required: true },
    { key: "last_name", label: "Nom", kind: "text" },
    { key: "email", label: "E-mail", kind: "text", required: true },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "address", label: "Adresse postale", kind: "text" },
    { key: "city", label: "Code postal et ville", kind: "text" },
    { key: "gift_for", label: "Pour (carte)", kind: "text" },
    { key: "message", label: "Message", kind: "textarea" },
    { key: "accessories", label: "Accessoires ajoutés", kind: "text" },
    {
      key: "status",
      label: "Statut",
      kind: "select",
      options: RESERVATION_STATUSES,
      required: true,
    },
    { key: "note", label: "Note", kind: "textarea" },
  ],
  art_quote_requests: [
    {
      key: "request",
      label: "Demande",
      kind: "text",
      required: true,
      hint: "Sur mesure, événement…",
    },
    { key: "occasion", label: "Occasion", kind: "text" },
    { key: "wished_on", label: "Date souhaitée", kind: "date" },
    { key: "pieces", label: "Pièces", kind: "number" },
    { key: "idea", label: "Ce qu'elle imagine", kind: "textarea" },
    { key: "budget", label: "Budget", kind: "text" },
    { key: "first_name", label: "Prénom", kind: "text" },
    { key: "email", label: "E-mail", kind: "text", required: true },
    { key: "status", label: "Statut", kind: "select", options: QUOTE_STATUSES, required: true },
    { key: "quote_amount", label: "Montant du devis (€)", kind: "money" },
    { key: "deposit_received", label: "Acompte reçu (€)", kind: "money" },
    { key: "note", label: "Note", kind: "textarea" },
  ],
  art_expenses: [
    { key: "spent_on", label: "Date", kind: "date", required: true },
    { key: "supplier", label: "Fournisseur", kind: "text", required: true },
    {
      key: "category",
      label: "Catégorie",
      kind: "select",
      options: EXPENSE_CATEGORIES,
      required: true,
    },
    { key: "description", label: "Description", kind: "text" },
    { key: "amount_ttc", label: "Montant TTC (€)", kind: "money", required: true },
    { key: "payment_method", label: "Moyen de paiement", kind: "select", options: PAYMENT_METHODS },
    { key: "receipt_filed", label: "Justificatif rangé", kind: "bool" },
    { key: "supplier_invoice", label: "N° facture fournisseur", kind: "text" },
    { key: "receipt_url", label: "Lien de la facture (Drive…)", kind: "text" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_fixed_costs: [
    { key: "name", label: "Charge", kind: "text", required: true },
    { key: "supplier", label: "Fournisseur", kind: "text" },
    { key: "amount", label: "Montant (€)", kind: "money" },
    { key: "frequency", label: "Fréquence", kind: "select", options: FREQUENCIES, required: true },
    { key: "since_on", label: "Depuis le", kind: "date" },
    { key: "active", label: "Active", kind: "bool" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_posts: [
    { key: "planned_on", label: "Date", kind: "date", required: true },
    { key: "planned_at", label: "Heure", kind: "time" },
    { key: "network", label: "Réseau", kind: "select", options: NETWORKS, required: true },
    { key: "format", label: "Format", kind: "select", options: POST_FORMATS },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT },
    { key: "hook", label: "Sujet / accroche", kind: "text", required: true },
    { key: "caption", label: "Légende et hashtags", kind: "textarea" },
    { key: "status", label: "Statut", kind: "select", options: POST_STATUSES, required: true },
    { key: "link", label: "Lien du post", kind: "text" },
    { key: "views", label: "Vues", kind: "number" },
    { key: "likes", label: "J'aime", kind: "number" },
    { key: "comments", label: "Commentaires", kind: "number" },
    { key: "shares", label: "Partages", kind: "number" },
    { key: "saves", label: "Enregistrements", kind: "number" },
    { key: "followers_gained", label: "Abonnés gagnés", kind: "number" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_followers: [
    { key: "noted_on", label: "Date du relevé", kind: "date", required: true },
    { key: "instagram", label: "Abonnés Instagram", kind: "number" },
    { key: "tiktok", label: "Abonnés TikTok", kind: "number" },
    { key: "notes", label: "Notes", kind: "text" },
  ],
  art_ads: [
    { key: "name", label: "Campagne", kind: "text", required: true },
    { key: "platform", label: "Plateforme", kind: "select", options: AD_PLATFORMS },
    { key: "product_id", label: "Produit", kind: "ref", ref: PRODUCT },
    { key: "objective", label: "Objectif", kind: "select", options: AD_OBJECTIVES },
    { key: "starts_on", label: "Début", kind: "date" },
    { key: "ends_on", label: "Fin", kind: "date" },
    { key: "budget", label: "Budget prévu (€)", kind: "money" },
    { key: "spent", label: "Dépensé (€)", kind: "money" },
    { key: "impressions", label: "Impressions", kind: "number" },
    { key: "clicks", label: "Clics", kind: "number" },
    { key: "orders", label: "Commandes obtenues", kind: "number" },
    { key: "revenue", label: "CA obtenu (€)", kind: "money" },
    { key: "status", label: "Statut", kind: "select", options: AD_STATUSES, required: true },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_tasks: [
    { key: "title", label: "Tâche", kind: "text", required: true },
    { key: "category", label: "Catégorie", kind: "select", options: TASK_CATEGORIES },
    { key: "due_on", label: "Échéance", kind: "date" },
    {
      key: "priority",
      label: "Priorité",
      kind: "select",
      options: TASK_PRIORITIES,
      required: true,
    },
    { key: "status", label: "Statut", kind: "select", options: TASK_STATUSES, required: true },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_documents: [],
  art_withdrawals: [
    {
      key: "status",
      label: "Statut",
      kind: "select",
      options: ["Reçue", "Produit retourné", "Remboursée", "Refusée (hors délai ou sur mesure)"],
      required: true,
    },
    { key: "first_name", label: "Prénom", kind: "text" },
    { key: "last_name", label: "Nom", kind: "text" },
    { key: "email", label: "E-mail", kind: "text", required: true },
    { key: "order_ref", label: "N° de commande ou de facture", kind: "text" },
    { key: "items", label: "Produits concernés", kind: "text" },
    { key: "ordered_on", label: "Commandé le", kind: "date" },
    { key: "received_on", label: "Reçu le", kind: "date" },
    {
      key: "order_id",
      label: "Commande concernée",
      kind: "ref",
      ref: { table: "art_orders" as const, label: (r: ArtRow) => [s(r.ref), s(r.invoice_number)].filter(Boolean).join(" · ") },
    },
    {
      key: "return_state",
      label: "État du produit au retour",
      kind: "select",
      options: [
        "Coffret fermé (sticker intact)",
        "Ouvert, bougie jamais allumée",
        "Bougie allumée",
        "Fondant entamé",
        "Bougie allumée et fondants entamés",
        "Non retourné",
      ],
      hint: "Prenez des photos à l'ouverture du colis : elles justifient une retenue",
    },
    {
      key: "deduction",
      label: "Retenue pour perte de valeur (€)",
      kind: "money",
      hint: "Calculée toute seule selon l'état (part de la bougie ou des fondants dans le prix). Modifiable ensuite",
    },
    { key: "refunded_on", label: "Remboursée le", kind: "date" },
    { key: "message", label: "Message de la cliente", kind: "textarea" },
    { key: "note", label: "Note interne", kind: "textarea" },
  ],
  art_pieces: [
    { key: "kind", label: "Type", kind: "select", options: ["Bougie", "Fondant", "Autre"], required: true },
    { key: "name", label: "Nom", kind: "text", required: true, hint: "Ex. Rideau rouge : pivoine" },
    { key: "product_id", label: "Dans le coffret", kind: "ref", ref: PRODUCT },
    { key: "scent", label: "Odeur", kind: "text", hint: "Ex. Pivoine (Smellingood)" },
    { key: "material_id", label: "Parfum du stock", kind: "ref", ref: MATERIAL },
    { key: "scent_rate", label: "Parfum (%)", kind: "decimal", hint: "Ex. 10" },
    { key: "sds_id", label: "Fiche de sécurité", kind: "ref", ref: SDS },
    { key: "mold", label: "Moule", kind: "text", hint: "Ex. Petits cœurs silicone" },
    { key: "weight_g", label: "Poids visé (g)", kind: "decimal", hint: "Fondant fini, cire + parfum (ex. 25)" },
    { key: "mold_volume_ml", label: "Volume du moule (ml d'eau)", kind: "decimal", hint: "Remplissez le moule d'eau et pesez" },
    { key: "per_box", label: "Nombre par coffret", kind: "number" },
    { key: "color", label: "Couleur", kind: "text" },
    { key: "wick", label: "Mèche (bougies)", kind: "text" },
    { key: "on_sale", label: "En vente", kind: "bool" },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  art_milestones: [
    { key: "label", label: "Étape", kind: "text", required: true, hint: "Ex. 1 mois" },
    { key: "due_on", label: "Date", kind: "date", required: true },
    {
      key: "target_units",
      label: "Exemplaires vendus visés (cumul)",
      kind: "number",
      required: true,
    },
    { key: "decision", label: "Décision si le seuil n'est pas atteint", kind: "textarea" },
  ],
};

/** Valeurs par défaut d'une nouvelle ligne. */
export const ART_DEFAULTS: Partial<Record<ArtTable, Record<string, ArtCell>>> = {
  art_customers: { status: "Cliente" },
  art_products: { kind: "Coffret", on_sale: true, limited_edition: false, launch_stock: 0 },
  art_materials: { category: "Autre", unit: "g" },
  art_recipe_lines: { part: "Pièce principale" },
  art_stock_moves: { kind: "Entrée" },
  art_batches: { ready: false },
  art_orders: {
    quantity: 1,
    payment_status: "En attente",
    status: "À préparer",
    discount: 0,
    shipping_billed: 0,
  },
  art_reservations: { kind: "Précommande", status: "Nouvelle", quantity: 1 },
  art_quote_requests: { status: "Nouvelle", pieces: 1 },
  art_expenses: { category: "Matières premières", receipt_filed: false },
  art_fixed_costs: { frequency: "Mensuelle", active: true },
  art_posts: { network: "Instagram et TikTok", status: "Idée" },
  art_ads: { status: "Idée" },
  art_tasks: { priority: "Normale", status: "À faire" },
  art_labels: { piece_kind: "Bougie" },
};

/** Ordre d'affichage par défaut de chaque table. */
export const ART_ORDER: Record<ArtTable, [string, boolean]> = {
  art_customers: ["first_contact_on", false],
  art_products: ["ref", true],
  art_materials: ["ref", true],
  art_recipe_lines: ["product_id", true],
  art_stock_moves: ["moved_on", false],
  art_batches: ["made_on", false],
  art_quality_tests: ["tested_on", false],
  art_labels: ["piece", true],
  art_sds: ["code", true],
  art_orders: ["ordered_on", false],
  art_reservations: ["created_at", false],
  art_quote_requests: ["created_at", false],
  art_expenses: ["spent_on", false],
  art_fixed_costs: ["name", true],
  art_posts: ["planned_on", true],
  art_followers: ["noted_on", false],
  art_ads: ["starts_on", false],
  art_tasks: ["due_on", true],
  art_milestones: ["due_on", true],
  art_documents: ["issued_on", false],
  art_pieces: ["name", true],
  art_withdrawals: ["created_at", false],
};

/* ---------- Réglages ---------- */
export type ArtSettings = {
  trade_name: string;
  tagline: string;
  sales_start_on: string | null;
  start_budget: number;
  monthly_net_goal: number;
  urssaf_rate: number;
  acre: boolean;
  acre_rate: number;
  cfp_rate: number;
  cma_rate: number;
  vl: boolean;
  vl_rate: number;
  micro_ceiling: number;
  vat_mention: string;
  shipping_cost: number;
  stock_alert: number;
  opening_balance: number | null;
  opening_balance_on: string | null;
  auto_invoice: boolean;
  auto_reminders: boolean;
  morning_summary: boolean;
  notify_email: string;
  payment_provider: string;
  public_slug: string | null;
  public_enabled: boolean;
  invoice_footer: string;
  maker_name: string;
  maker_address: string;
  candle_instructions: string;
  melt_instructions: string;
};
/** Taux 2026 de la micro-entreprise, vente de marchandises (à vérifier chaque année sur autoentrepreneur.urssaf.fr). */
export const DEFAULT_ART_SETTINGS: ArtSettings = {
  trade_name: "",
  tagline: "",
  sales_start_on: null,
  start_budget: 0,
  monthly_net_goal: 0,
  urssaf_rate: 0.123,
  acre: false,
  acre_rate: 0.093,
  cfp_rate: 0.003,
  cma_rate: 0.0037,
  vl: false,
  vl_rate: 0.01,
  micro_ceiling: 203100,
  vat_mention: "TVA non applicable, art. 293 B du CGI",
  shipping_cost: 5.99,
  stock_alert: 1,
  opening_balance: null,
  opening_balance_on: null,
  auto_invoice: false,
  auto_reminders: true,
  morning_summary: false,
  notify_email: "",
  payment_provider: "",
  public_slug: null,
  public_enabled: false,
  invoice_footer: "",
  maker_name: "",
  maker_address: "",
  candle_instructions:
    "Ne jamais laisser une bougie allumée sans surveillance. Ne jamais allumer une bougie près d'objets qui peuvent prendre feu. Toujours garder une bougie hors de portée des enfants et des animaux. Poser sur un support résistant à la chaleur. Couper la mèche à 5 mm avant chaque allumage. Éteindre avec un éteignoir.",
  melt_instructions:
    "À utiliser dans un brûle-parfum prévu à cet effet. Ne jamais laisser un brûle-parfum allumé sans surveillance. Garder hors de portée des enfants et des animaux.",
};

const n = (v: unknown) => Number(v ?? 0) || 0;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Taux total prélevé sur le CA encaissé (cotisations, CFP, CMA, versement libératoire). */
export function totalRate(
  st: Pick<
    ArtSettings,
    "acre" | "acre_rate" | "urssaf_rate" | "cfp_rate" | "cma_rate" | "vl" | "vl_rate"
  >,
): number {
  return (
    (st.acre ? st.acre_rate : st.urssaf_rate) + st.cfp_rate + st.cma_rate + (st.vl ? st.vl_rate : 0)
  );
}

/* ---------- Calculateur de coulée (onglets Calculateur bougies / fondants) ---------- */
export type PourInput = {
  /** Volume d'eau du moule (ml) : remplir le moule d'eau et mesurer. */
  waterMl: number;
  /** Densité de la cire (0,86 à 0,92 pour la plupart des cires végétales). */
  density: number;
  /** Taux de parfum, en % du poids de cire (ex. 10). */
  fragrancePct: number;
  /** Taux de colorant, en % (ex. 0,1). */
  dyePct: number;
  /** Nombre d'exemplaires à couler. */
  units: number;
  /** Marge de perte (cire restée dans le pichet), en %. */
  lossPct: number;
};
export type PourResult = {
  totalPerUnit: number;
  waxPerUnit: number;
  fragrancePerUnit: number;
  dyePerUnit: number;
  waxToWeigh: number;
  fragranceToWeigh: number;
  dyeToWeigh: number;
};
/** Poids total d'un exemplaire = volume × densité ; le parfum est compté dans ce poids (cire + parfum = total). */
export function pour(i: PourInput): PourResult {
  const total = Math.max(0, i.waterMl) * Math.max(0, i.density);
  const f = Math.max(0, i.fragrancePct) / 100,
    d = Math.max(0, i.dyePct) / 100;
  const wax = total / (1 + f + d);
  const loss = 1 + Math.max(0, i.lossPct) / 100;
  const u = Math.max(0, Math.round(i.units));
  return {
    totalPerUnit: round2(total),
    waxPerUnit: round2(wax),
    fragrancePerUnit: round2(wax * f),
    dyePerUnit: round2(wax * d),
    waxToWeigh: Math.ceil(wax * u * loss),
    fragranceToWeigh: Math.ceil(wax * f * u * loss),
    dyeToWeigh: round2(wax * d * u * loss),
  };
}

/** Fondants (onglet Calculateur fondants) : on part du poids visé du fondant fini ; parfum = poids × taux, cire = le reste. */
export function pourByWeight(i: {
  targetG: number;
  fragrancePct: number;
  dyePct: number;
  units: number;
  lossPct: number;
}): PourResult {
  const total = Math.max(0, i.targetG);
  const fragrance = (total * Math.max(0, i.fragrancePct)) / 100;
  const dye = (total * Math.max(0, i.dyePct)) / 100;
  const wax = Math.max(0, total - fragrance - dye);
  const loss = 1 + Math.max(0, i.lossPct) / 100;
  const u = Math.max(0, Math.round(i.units));
  return {
    totalPerUnit: round2(total),
    waxPerUnit: round2(wax),
    fragrancePerUnit: round2(fragrance),
    dyePerUnit: round2(dye),
    waxToWeigh: Math.ceil(wax * u * loss),
    fragranceToWeigh: Math.ceil(fragrance * u * loss),
    dyeToWeigh: round2(dye * u * loss),
  };
}

/* ---------- Étiquettes CLP : texte prêt à coller (onglet Étiquettes CLP) ---------- */
const filled = (v: unknown) => {
  const t = s(v);
  return t && !/^aucun(e)?$/i.test(t) ? t : "";
};
/** Le classement « santé » (pictogramme) impose pictogramme, mention, « Contient » et code UFI. */
export function sdsNeedsUfi(sds: ArtRow | undefined): boolean {
  return Boolean(sds && filled(sds.pictograms));
}
export function labelText(
  label: ArtRow,
  sds: ArtRow | undefined,
  st: Pick<
    ArtSettings,
    "trade_name" | "maker_name" | "maker_address" | "candle_instructions" | "melt_instructions"
  >,
): string {
  const kind =
    label.piece_kind === "Fondant"
      ? "fondant parfumé"
      : label.piece_kind === "Bougie"
        ? "bougie parfumée"
        : "";
  const lines: string[] = [`${s(label.piece)}${kind ? ` · ${kind}` : ""}`];
  if (sds) {
    if (filled(sds.pictograms)) lines.push(`Pictogramme(s) : ${filled(sds.pictograms)}`);
    if (filled(sds.signal_word)) lines.push(filled(sds.signal_word));
    if (filled(sds.contains)) lines.push(`Contient : ${filled(sds.contains)}`);
    if (filled(sds.hazard_statements)) lines.push(filled(sds.hazard_statements));
    if (filled(sds.precautionary_statements)) lines.push(filled(sds.precautionary_statements));
    if (filled(sds.euh208)) lines.push(filled(sds.euh208));
    if (sdsNeedsUfi(sds)) lines.push(`UFI : ${s(label.ufi) || "(code à obtenir)"}`);
  } else lines.push("(choisissez la fiche de sécurité du parfum)");
  const instr =
    label.piece_kind === "Fondant"
      ? st.melt_instructions
      : label.piece_kind === "Bougie"
        ? st.candle_instructions
        : "";
  if (instr) lines.push(instr);
  if (label.net_weight_g) lines.push(`Poids net : ${s(label.net_weight_g)} g`);
  lines.push(`Lot : ${s(label.lot) || "(à compléter)"}`);
  lines.push(
    [st.trade_name, st.maker_name, st.maker_address || "(adresse)"].filter(Boolean).join(" · "),
  );
  return lines.join("\n");
}

/* ---------- Tests de combustion : diagnostic de la mèche ---------- */
export type BurnDiagnosis = { tone: "success" | "warning" | "danger" | "info"; text: string };
/**
 * Règles d'atelier : après 2 h environ, la cire doit être fondue presque jusqu'au bord (à 0,5 cm près),
 * flamme de 1,5 à 3 cm, sans fumée noire ni champignon. Une flamme trop haute, de la fumée ou un champignon
 * = mèche trop grosse ; un puits étroit = mèche trop petite.
 */
export function burnDiagnosis(t: ArtRow): BurnDiagnosis {
  const hours = n(t.hours),
    diameter = n(t.diameter_cm),
    pool = n(t.melt_pool_cm),
    flame = n(t.flame_cm);
  if (!hours && !pool && !flame && !t.black_smoke && !t.mushrooming && !t.dripping)
    return { tone: "info", text: "Essai à compléter" };
  const tooBig: string[] = [];
  if (flame > 3) tooBig.push("flamme trop haute");
  if (t.black_smoke) tooBig.push("fumée noire");
  if (t.mushrooming) tooBig.push("champignon");
  if (t.dripping) tooBig.push("cire qui coule");
  if (tooBig.length)
    return {
      tone: "danger",
      text: `Mèche trop grosse (${tooBig.join(", ")}) : essayer la taille en dessous`,
    };
  if (hours >= 2 && diameter > 0 && pool > 0 && pool < diameter - 0.5)
    return {
      tone: "warning",
      text: "Mèche trop petite (puits de cire étroit) : essayer la taille au-dessus",
    };
  if (flame > 0 && flame < 1.5)
    return { tone: "warning", text: "Flamme faible : mèche un peu petite ou parfum trop dosé" };
  if (hours < 2) return { tone: "info", text: "Continuer l'essai jusqu'à 2 h au moins" };
  if (n(t.scent_hot) > 0 && n(t.scent_hot) <= 2)
    return {
      tone: "warning",
      text: "Combustion correcte mais odeur allumée faible : revoir le parfum ou le dosage",
    };
  return { tone: "success", text: "Mèche adaptée" };
}

/* ---------- Tableau de bord « Mon mois » ---------- */
export type Monthly = {
  month: string;
  revenue: number;
  units: number;
  orders: number;
  expenses: number;
  urssaf_due: number;
  declared_on?: string | null;
  paid_on?: string | null;
  declare_before?: string;
};
export type ProductOverview = ArtRow & {
  ref: string;
  name: string;
  price_ttc: number | null;
  launch_stock: number;
  ready: number;
  sold: number;
  booked: number;
  available: number;
  bookable: number;
  unit_cost: number;
  net_margin: number | null;
  missing_prices: number;
  low: boolean;
};

export const monthKey = (d: Date | string) => {
  const x = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00`) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-01`;
};
export const prevMonthKey = (key: string) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
};

export type MonthPoint = {
  revenue: number;
  orders: number;
  units: number;
  basket: number;
  expenses: number;
  urssaf: number;
  net: number;
};
export function monthPoint(rows: readonly Partial<Monthly>[], key: string): MonthPoint {
  const r = rows.find((x) => String(x.month ?? "").slice(0, 10) === key);
  const revenue = n(r?.revenue),
    orders = n(r?.orders),
    expenses = n(r?.expenses),
    urssaf = n(r?.urssaf_due);
  return {
    revenue,
    orders,
    units: n(r?.units),
    basket: orders ? round2(revenue / orders) : 0,
    expenses,
    urssaf,
    net: round2(revenue - expenses - urssaf),
  };
}

/** Phrase d'objectif : « Il te manque X € pour ton objectif… soit environ N exemplaires en J jours. » */
export function goalSentence(
  net: number,
  goal: number,
  avgNetPerUnit: number,
  today = new Date(),
): string {
  if (!goal) return "Indique ton objectif de revenu net mensuel dans Paramètres.";
  if (net >= goal)
    return `Objectif atteint : ${round2(net).toFixed(2).replace(".", ",")} € nets ce mois-ci.`;
  const missing = Math.ceil(goal - net);
  const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const days = Math.max(0, end.getDate() - today.getDate());
  const units = avgNetPerUnit > 0 ? Math.ceil(missing / avgNetPerUnit) : null;
  return `Il te manque ${missing} € pour ton objectif de ${Math.round(goal)} € nets${
    units !== null ? `, soit environ ${units} exemplaire(s) à vendre` : ""
  } en ${days} jour(s).`;
}

/** Liste « À faire maintenant » (reprend la colonne d'actions de l'onglet Mon mois). */
export function nowActions(input: {
  settings: ArtSettings;
  hasSiret: boolean;
  hasAddress: boolean;
  orders: readonly ArtRow[];
  products: readonly ProductOverview[];
  materials: readonly ArtRow[];
  posts: readonly ArtRow[];
  followers: readonly ArtRow[];
  tasks: readonly ArtRow[];
  reservations: readonly ArtRow[];
  quotes: readonly ArtRow[];
  urssaf: readonly Partial<Monthly & { declared_on: string | null; declare_before: string }>[];
  today?: Date;
}): string[] {
  const today = input.today ?? new Date();
  const iso = today.toISOString().slice(0, 10);
  const plus = (d: number) => new Date(today.getTime() + d * 86400000).toISOString().slice(0, 10);
  const out: string[] = [];
  for (const o of input.orders) {
    if (o.status === "Annulée") continue;
    if (o.payment_status === "En attente")
      out.push(
        `Relancer le paiement de la commande ${s(o.ref)} (${round2(n(o.total_ttc)).toFixed(2).replace(".", ",")} €)`,
      );
    else if (o.payment_status === "Payé" && o.status === "À préparer")
      out.push(`Préparer la commande ${s(o.ref)}`);
    else if (o.payment_status === "Payé" && o.status === "Prête")
      out.push(`Expédier la commande ${s(o.ref)}`);
    if (o.invoice_number && !o.invoice_sent_on)
      out.push(`Envoyer la facture ${s(o.invoice_number)}`);
  }
  const fresh = input.reservations.filter((r) => r.status === "Nouvelle").length;
  if (fresh) out.push(`${fresh} réservation(s) du site à traiter (envoyer le lien de paiement)`);
  const quotes = input.quotes.filter((q) => q.status === "Nouvelle").length;
  if (quotes) out.push(`${quotes} demande(s) de devis à traiter`);
  for (const p of input.products) {
    if (p.on_sale === false || !p.launch_stock) continue;
    const missing = n(p.launch_stock) - n(p.available);
    if (missing > 0) out.push(`Fabriquer ${missing} ${s(p.name)} pour retrouver le stock prévu`);
  }
  for (const m of input.materials) if (m.low) out.push(`Racheter : ${s(m.name)}`);
  const soon = input.posts.filter(
    (p) => s(p.planned_on) >= iso && s(p.planned_on) <= plus(3) && p.status !== "Annulée",
  );
  if (!soon.length)
    out.push("Aucune publication prévue dans les 3 prochains jours : ajoutes-en une");
  const lastFollow = input.followers
    .map((f) => s(f.noted_on))
    .sort()
    .pop();
  if (!lastFollow || lastFollow < plus(-7))
    out.push("Noter tes abonnés Instagram et TikTok de la semaine");
  for (const u of input.urssaf)
    if (!u.declared_on && u.declare_before && monthKey(today) > String(u.month).slice(0, 10))
      out.push(
        `Déclarer le CA de ${frMonth(String(u.month))} à l'URSSAF avant le ${frDate(u.declare_before)}`,
      );
  if (!input.hasSiret)
    out.push("Manque : ton SIRET dans Paramètres (obligatoire sur les factures)");
  if (!input.hasAddress) out.push("Manque : ton adresse dans Paramètres (pour les factures)");
  const missingPrices = input.products.reduce((a, p) => a + n(p.missing_prices), 0);
  if (missingPrices)
    out.push(
      `Manque : ${missingPrices} prix d'achat, ton prix de revient est sous-estimé (Mouvements de stock, type Entrée)`,
    );
  if (input.settings.opening_balance === null)
    out.push(
      "Manque : le solde de départ de ton compte dans Paramètres (pour suivre ta trésorerie)",
    );
  for (const t of input.tasks) {
    if (t.status === "Fait" || t.status === "Abandonné") continue;
    if (t.due_on && s(t.due_on) < iso) out.push(`En retard : ${s(t.title)}`);
    else if (t.due_on && s(t.due_on) <= plus(7))
      out.push(`Avant le ${frDate(s(t.due_on))} : ${s(t.title)}`);
    else if (t.priority === "Haute") out.push(`Priorité haute : ${s(t.title)}`);
  }
  return out;
}

/** Points d'étape : où en est-on à chaque échéance. */
export function milestoneState(
  m: ArtRow,
  soldUntil: number,
  today = new Date(),
): { label: string; tone: "success" | "warning" | "danger" | "info" } {
  const due = s(m.due_on),
    target = n(m.target_units),
    iso = today.toISOString().slice(0, 10);
  if (soldUntil >= target) return { label: "Atteint", tone: "success" };
  if (due > iso) return { label: "À venir", tone: "info" };
  return { label: "Pas atteint", tone: "danger" };
}

export const frDate = (v: unknown) =>
  v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "";
export const frMonth = (v: unknown) =>
  v
    ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR", {
        month: "long",
        year: "numeric",
      })
    : "";

/* ---------- Métiers : le menu s'adapte aux activités cochées ---------- */
export type ArtProfile = { label: string; hidden: string[]; rename: Record<string, string> };
/** Onglets propres à la fabrication de bougies, fondants et produits parfumés. */
const CANDLE_TABS = ["/mes-creations", "/tests-qualite", "/etiquettes-clp", "/fiches-securite", "/calculateur"];
const TABS_BY_TRADE: Record<string, string[]> = {
  bougies: CANDLE_TABS,
  savons_cosmetiques: ["/mes-creations", "/etiquettes-clp", "/fiches-securite", "/calculateur"],
  parfums_interieur: ["/mes-creations", "/etiquettes-clp", "/fiches-securite", "/calculateur"],
  bijoux: [],
  ceramique: [],
  couture_textile: [],
  papeterie: [],
  maroquinerie: [],
  deco_bois: [],
  epicerie_fine: ["/calculateur"],
};
export const ART_ACTIVITY_TABS = [...new Set(Object.values(TABS_BY_TRADE).flat())];
const LABELS: Record<string, string> = {
  bougies: "Bougies & fondants",
  savons_cosmetiques: "Savons & cosmétiques",
  parfums_interieur: "Parfums d'intérieur",
  bijoux: "Bijoux",
  ceramique: "Céramique & poterie",
  couture_textile: "Couture & textile",
  papeterie: "Papeterie & illustration",
  maroquinerie: "Maroquinerie & cuir",
  deco_bois: "Déco & bois",
  epicerie_fine: "Épicerie fine artisanale",
};
export function artProfile(tradeKeys: readonly string[] | null | undefined): ArtProfile {
  const keys = (tradeKeys ?? []).filter(Boolean);
  const all = !keys.length || keys.includes("tous");
  const open = new Set(all ? ART_ACTIVITY_TABS : keys.flatMap((k) => TABS_BY_TRADE[k] ?? []));
  return {
    label: all
      ? "Artisans & créateurs"
      : keys.length === 1
        ? (LABELS[keys[0]!] ?? "Artisans & créateurs")
        : "Créations artisanales",
    hidden: ART_ACTIVITY_TABS.filter((t) => !open.has(t)),
    rename: {},
  };
}

/* ---------- Calculateur « coffret complet » : coulée de toutes les pièces d'un coffret ---------- */
export type BoxPourLine = {
  id: string;
  name: string;
  kind: string;
  mold: string;
  scent: string;
  material_id: string | null;
  count: number;
  volumeMl: number | null;
  byWeight: boolean;
  waxG: number;
  fragranceG: number;
};
/**
 * Pour N coffrets : chaque pièce (bougie, fondants) × nombre par coffret × N, volume d'eau du moule × densité de la cire,
 * parfum au taux de la pièce (10 % par défaut), plus la perte. Une pièce sans volume de moule est signalée (volume null).
 */
export function boxPour(pieces: readonly ArtRow[], boxes: number, lossPct = 5, density = 0.9): { lines: BoxPourLine[]; waxG: number; fragranceG: number; missing: number } {
  const loss = 1 + Math.max(0, lossPct) / 100;
  const n = Math.max(0, Math.round(boxes));
  const lines = pieces.map((p) => {
    const vol = Number(p.mold_volume_ml) > 0 ? Number(p.mold_volume_ml) : null;
    const weight = Number(p.weight_g) > 0 ? Number(p.weight_g) : null;
    const rate = Number(p.scent_rate ?? 10) / 100;
    const count = (Number(p.per_box) || 1) * n;
    // Poids visé (fondants) : parfum = poids × taux, cire = le reste. Sinon volume du moule × densité, parfum en plus de la cire.
    const total = weight ? weight * count * loss : vol ? vol * density * count * loss : 0;
    const wax = weight ? total * (1 - rate) : total / (1 + rate);
    const fragrance = weight ? total * rate : wax * rate;
    return {
      id: p.id,
      name: s(p.name),
      kind: s(p.kind),
      mold: s(p.mold),
      scent: s(p.scent),
      material_id: (p.material_id as string | null) ?? null,
      count,
      volumeMl: vol ?? (weight ? weight : null),
      byWeight: Boolean(weight),
      waxG: Math.round(wax * 10) / 10,
      fragranceG: Math.round(fragrance * 10) / 10,
    };
  });
  return {
    lines,
    waxG: Math.round(lines.reduce((a, l) => a + l.waxG, 0) * 10) / 10,
    fragranceG: Math.round(lines.reduce((a, l) => a + l.fragranceG, 0) * 10) / 10,
    missing: lines.filter((l) => l.volumeMl === null).length,
  };
}

/* ---------- Trésorerie : aujourd'hui (J0) et 90 jours ---------- */
export type CashEvent = { date: string; label: string; amount: number; kind: "Encaissement attendu" | "Charge fixe" | "URSSAF" };
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/**
 * Solde du jour = dernier solde saisi + recettes encaissées depuis − dépenses payées depuis.
 * Prévision 90 jours : commandes en attente (sous 7 jours), factures émises (30 jours après émission),
 * charges fixes actives (au jour de leur début, selon leur fréquence), URSSAF non payée (date limite de déclaration).
 */
export function treasuryForecast(i: {
  today: string;
  balance: number | null;
  balanceOn: string | null;
  receipts: readonly ArtRow[];
  expenses: readonly ArtRow[];
  orders: readonly ArtRow[];
  documents: readonly ArtRow[];
  fixedCosts: readonly ArtRow[];
  monthly: readonly ArtRow[];
  days?: number;
}) {
  const end = addDays(i.today, i.days ?? 90);
  const since = i.balanceOn ?? "0000-01-01";
  const inRange = (d: unknown) => typeof d === "string" && d > since && d <= i.today;
  const cashedSince = i.receipts.filter((r) => inRange(r.paid_on)).reduce((a, r) => a + n(r.total_ttc), 0);
  const spentSince = i.expenses.filter((r) => inRange(r.spent_on)).reduce((a, r) => a + n(r.amount_ttc), 0);
  const today = i.balance == null ? null : Math.round((i.balance + cashedSince - spentSince) * 100) / 100;
  const ev: CashEvent[] = [];
  const clamp = (d: string) => (d < i.today ? i.today : d);
  for (const o of i.orders) {
    if (o.payment_status !== "En attente" || o.status === "Annulée" || !(n(o.total_ttc) > 0)) continue;
    ev.push({ date: clamp(addDays(s(o.ordered_on) || i.today, 7)), label: `Commande ${s(o.ref)}`, amount: n(o.total_ttc), kind: "Encaissement attendu" });
  }
  for (const d of i.documents) {
    if (d.kind !== "Facture" || d.status !== "Émise") continue;
    ev.push({ date: clamp(addDays(s(d.issued_on) || i.today, 30)), label: `Facture ${s(d.ref)}`, amount: n(d.total_ttc), kind: "Encaissement attendu" });
  }
  const step: Record<string, number> = { Mensuelle: 1, Trimestrielle: 3, Semestrielle: 6, Annuelle: 12 };
  for (const f of i.fixedCosts) {
    if (f.active === false || !(n(f.amount) > 0)) continue;
    const every = step[s(f.frequency)] ?? 1;
    let d = new Date(`${s(f.since_on) || i.today}T12:00:00Z`);
    while (d.toISOString().slice(0, 10) <= i.today) d.setUTCMonth(d.getUTCMonth() + every);
    for (; d.toISOString().slice(0, 10) <= end; d.setUTCMonth(d.getUTCMonth() + every))
      ev.push({ date: d.toISOString().slice(0, 10), label: s(f.name), amount: -n(f.amount), kind: "Charge fixe" });
  }
  for (const m of i.monthly) {
    if (m.paid_on || !(n(m.urssaf_due) > 0)) continue;
    const due = s(m.declare_before);
    if (!due || due > end) continue;
    ev.push({ date: clamp(due), label: `URSSAF ${s(m.month).slice(0, 7)}`, amount: -n(m.urssaf_due), kind: "URSSAF" });
  }
  ev.sort((a, b) => a.date.localeCompare(b.date));
  let run = today ?? 0;
  const rows = ev.map((e) => ({ ...e, balance: Math.round((run += e.amount) * 100) / 100 }));
  const at = (d: string) => rows.filter((r) => r.date <= d).at(-1)?.balance ?? today ?? 0;
  const low = rows.reduce((m, r) => (r.balance < m.balance ? { balance: r.balance, date: r.date } : m), { balance: today ?? 0, date: i.today });
  return { today, cashedSince, spentSince, rows, in30: at(addDays(i.today, 30)), in90: at(end), low };
}
