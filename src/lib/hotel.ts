/**
 * LENK OS Hôtellerie & Gîtes : description des modules métier (champs, listes), calquée sur le classeur
 * « LENK OS ERP — Hôtellerie & Gîtes ». Fonctions pures, partagées entre le serveur et l'écran.
 */

export type HotelTable =
  | "hotel_units"
  | "hotel_seasons"
  | "hotel_rates"
  | "hotel_channels"
  | "hotel_guests"
  | "hotel_extras"
  | "hotel_bookings"
  | "hotel_booking_extras"
  | "hotel_housekeeping"
  | "hotel_checks"
  | "hotel_supplies"
  | "hotel_message_templates"
  | "hotel_calendar_links";

export const HOTEL_TABLES: readonly HotelTable[] = [
  "hotel_units",
  "hotel_seasons",
  "hotel_rates",
  "hotel_channels",
  "hotel_guests",
  "hotel_extras",
  "hotel_bookings",
  "hotel_booking_extras",
  "hotel_housekeeping",
  "hotel_checks",
  "hotel_supplies",
  "hotel_message_templates",
  "hotel_calendar_links",
];
export const isHotelTable = (v: unknown): v is HotelTable =>
  typeof v === "string" && (HOTEL_TABLES as readonly string[]).includes(v);

export type HotelCell = string | number | boolean | null;
/** Colonnes lues dans les tables hotel_* (y compris celles calculées par la base). */
export type HotelKey =
  | "_warnings"
  | "active"
  | "activity"
  | "adults"
  | "arrival"
  | "base_rate"
  | "body"
  | "booking_id"
  | "booking_type"
  | "breakfast_enabled"
  | "building"
  | "capacity"
  | "channel_id"
  | "checkin_time"
  | "checkout_time"
  | "children"
  | "city"
  | "classification"
  | "cleaning_fee"
  | "code"
  | "collects_tourist_tax"
  | "commission"
  | "commission_rate"
  | "company_id"
  | "condition"
  | "country"
  | "created_at"
  | "decision"
  | "default_deposit"
  | "departure"
  | "deposit_amount"
  | "deposit_paid"
  | "done_on"
  | "email"
  | "ends_on"
  | "establishment_name"
  | "events_count"
  | "external_uid"
  | "extra_id"
  | "extras_amount"
  | "guest_id"
  | "guest_name"
  | "house_rules"
  | "ical_token"
  | "import_blocked"
  | "initial_stock"
  | "invoice_id"
  | "keys"
  | "kind"
  | "label"
  | "last_message"
  | "last_status"
  | "last_synced_at"
  | "linen"
  | "linen_alert_threshold"
  | "lost"
  | "min_nights"
  | "min_threshold"
  | "moment"
  | "monthly_revenue_target"
  | "name"
  | "needs_completion"
  | "net_amount"
  | "nightly_rate"
  | "nights"
  | "nights_amount"
  | "notes"
  | "payment_status"
  | "phone"
  | "planned_on"
  | "preferences"
  | "price"
  | "priority"
  | "purchased"
  | "quantity"
  | "rate_override"
  | "ref"
  | "restock_notes"
  | "season_id"
  | "security_deposit"
  | "security_deposit_retained"
  | "security_deposit_status"
  | "source_link_id"
  | "staff"
  | "starts_on"
  | "status"
  | "stock"
  | "subject"
  | "time_slot"
  | "total"
  | "total_ttc"
  | "tourist_tax"
  | "tourist_tax_additional_rate"
  | "tourist_tax_cap"
  | "tourist_tax_collected_by_channel"
  | "tourist_tax_flat"
  | "tourist_tax_mode"
  | "tourist_tax_rate"
  | "unit"
  | "unit_id"
  | "unit_price"
  | "updated_at"
  | "url"
  | "used"
  | "vat_rate";
export type HotelRow = { id: string } & Partial<Record<HotelKey, HotelCell>>;
/** Lecture d'une colonne par son nom (champs de formulaire). */
export const hcell = (r: HotelRow | null | undefined, key: string): HotelCell | undefined =>
  r ? (r as unknown as Record<string, HotelCell>)[key] : undefined;

export type HotelFieldKind =
  "text" | "textarea" | "number" | "money" | "percent" | "date" | "select" | "ref" | "bool";
export type HotelField = {
  key: string;
  label: string;
  kind: HotelFieldKind;
  options?: readonly string[];
  ref?: { table: HotelTable; label: string };
  required?: boolean;
  hint?: string;
};

export const UNIT_KINDS = [
  "Gîte",
  "Chambre",
  "Chambre d'hôtes",
  "Suite",
  "Lodge",
  "Villa",
  "Cabane",
  "Studio",
  "Appartement",
  "Mobil-home",
  "Autre",
] as const;
export const BOOKING_TYPES = [
  "Séjour particulier",
  "Séjour professionnel",
  "Week-end événement",
  "Privatisation complète",
  "Séminaire",
  "Autre",
] as const;
export const BOOKING_STATUSES = [
  "Option",
  "Confirmée",
  "En cours",
  "Terminée",
  "Annulée",
  "No-show",
] as const;
export const PAYMENT_STATUSES = ["En attente", "Acompte reçu", "Payée", "Remboursée"] as const;
export const DEPOSIT_STATUSES = [
  "Non demandée",
  "Empreinte CB",
  "Encaissée",
  "Restituée",
  "Retenue partielle",
] as const;
export const GUEST_KINDS = [
  "Particulier",
  "Famille",
  "Couple",
  "Groupe d'amis",
  "Professionnel",
  "Comité d'entreprise",
  "Agence",
] as const;
export const EXTRA_UNITS = [
  "par séjour",
  "par nuit",
  "par personne",
  "par personne et par nuit",
] as const;
export const HOUSEKEEPING_KINDS = [
  "Ménage complet départ",
  "Grand ménage départ",
  "Ménage premium départ",
  "Recouche / ménage quotidien",
  "Contrôle avant arrivée",
  "Maintenance / réparation",
] as const;
export const HOUSEKEEPING_STATUSES = ["À faire", "En cours", "Conforme", "À reprendre"] as const;
export const CHECK_KINDS = ["Check-in", "Check-out"] as const;
export const CHECK_CONDITIONS = [
  "Conforme",
  "Conforme avec remarques",
  "Dégâts constatés",
  "Ménage insuffisant",
  "Objet manquant",
] as const;
export const MESSAGE_MOMENTS = [
  "Confirmation",
  "J-7 avant l'arrivée",
  "Jour d'arrivée",
  "Pendant le séjour",
  "Après le départ",
  "Relance avis",
] as const;
export const CLASSIFICATIONS = [
  "Non classé",
  "1 étoile",
  "2 étoiles",
  "3 étoiles",
  "4 étoiles",
  "5 étoiles",
  "Palace",
  "Chambre d'hôtes",
] as const;

export const HOTEL_FIELDS: Record<HotelTable, HotelField[]> = {
  hotel_units: [
    { key: "code", label: "Référence", kind: "text", required: true, hint: "Ex. GIT-01, LOD-01" },
    { key: "name", label: "Nom de l'hébergement", kind: "text", required: true },
    { key: "kind", label: "Type", kind: "select", options: UNIT_KINDS, required: true },
    { key: "capacity", label: "Capacité (personnes)", kind: "number", required: true },
    { key: "building", label: "Bâtiment / secteur", kind: "text" },
    { key: "address", label: "Adresse exacte d'arrivée", kind: "text", hint: "Donnée au voyageur uniquement une fois le séjour payé" },
    { key: "arrival_instructions", label: "Instructions d'arrivée (code, clés, wifi…)", kind: "textarea", hint: "Donnée au voyageur uniquement une fois le séjour payé" },
    {
      key: "base_rate",
      label: "Prix de base par nuit (€)",
      kind: "money",
      required: true,
      hint: "Appliqué hors saison tarifaire",
    },
    { key: "cleaning_fee", label: "Forfait ménage (€)", kind: "money" },
    {
      key: "deposit_amount",
      label: "Caution (€)",
      kind: "money",
      hint: "Vide = caution par défaut de l'établissement",
    },
    { key: "min_nights", label: "Séjour minimum (nuits)", kind: "number" },
    { key: "active", label: "Ouvert à la réservation", kind: "bool" },
    { key: "notes", label: "Équipements & remarques", kind: "textarea" },
  ],
  hotel_seasons: [
    {
      key: "name",
      label: "Saison",
      kind: "text",
      required: true,
      hint: "Ex. Haute saison, Fêtes, Week-end",
    },
    { key: "starts_on", label: "Du", kind: "date", required: true },
    { key: "ends_on", label: "Au (inclus)", kind: "date", required: true },
    {
      key: "priority",
      label: "Priorité (1 à 9)",
      kind: "number",
      hint: "En cas de chevauchement, la plus haute l'emporte",
    },
    { key: "min_nights", label: "Séjour minimum (nuits)", kind: "number" },
  ],
  hotel_rates: [
    {
      key: "unit_id",
      label: "Hébergement",
      kind: "ref",
      ref: { table: "hotel_units", label: "name" },
      required: true,
    },
    {
      key: "season_id",
      label: "Saison",
      kind: "ref",
      ref: { table: "hotel_seasons", label: "name" },
      required: true,
    },
    { key: "nightly_rate", label: "Prix par nuit (€)", kind: "money", required: true },
  ],
  hotel_channels: [
    { key: "name", label: "Canal", kind: "text", required: true },
    {
      key: "commission_rate",
      label: "Commission (%)",
      kind: "percent",
      hint: "Calculée sur nuitées + ménage",
    },
    {
      key: "collects_tourist_tax",
      label: "La plateforme collecte la taxe de séjour",
      kind: "bool",
    },
    {
      key: "collects_payment",
      label: "La plateforme encaisse le voyageur",
      kind: "bool",
      hint: "Airbnb, Abritel… : aucun impayé à suivre, le voyageur a déjà payé la plateforme",
    },
    { key: "active", label: "Actif", kind: "bool" },
  ],
  hotel_guests: [
    { key: "name", label: "Nom du voyageur", kind: "text", required: true },
    { key: "kind", label: "Type", kind: "select", options: GUEST_KINDS },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "email", label: "E-mail", kind: "text" },
    { key: "city", label: "Ville", kind: "text" },
    { key: "country", label: "Pays", kind: "text" },
    { key: "preferences", label: "Préférences & remarques", kind: "textarea" },
  ],
  hotel_extras: [
    { key: "name", label: "Prestation", kind: "text", required: true },
    { key: "price", label: "Prix (€)", kind: "money", required: true },
    { key: "unit", label: "Facturé", kind: "select", options: EXTRA_UNITS, required: true },
    { key: "active", label: "Proposée", kind: "bool" },
  ],
  hotel_bookings: [
    {
      key: "guest_id",
      label: "Voyageur (fichier)",
      kind: "ref",
      ref: { table: "hotel_guests", label: "name" },
    },
    {
      key: "guest_name",
      label: "Nom affiché",
      kind: "text",
      hint: "Rempli avec le voyageur choisi si laissé vide",
    },
    {
      key: "unit_id",
      label: "Hébergement",
      kind: "ref",
      ref: { table: "hotel_units", label: "name" },
      required: true,
    },
    {
      key: "channel_id",
      label: "Canal de réservation",
      kind: "ref",
      ref: { table: "hotel_channels", label: "name" },
    },
    { key: "arrival", label: "Arrivée", kind: "date", required: true },
    { key: "departure", label: "Départ", kind: "date", required: true },
    { key: "adults", label: "Adultes", kind: "number", required: true },
    { key: "children", label: "Enfants (−18 ans, exonérés de taxe)", kind: "number" },
    { key: "booking_type", label: "Type de séjour", kind: "select", options: BOOKING_TYPES },
    {
      key: "status",
      label: "Statut du séjour",
      kind: "select",
      options: BOOKING_STATUSES,
      required: true,
    },
    {
      key: "payment_status",
      label: "Paiement",
      kind: "select",
      options: PAYMENT_STATUSES,
      required: true,
    },
    { key: "deposit_paid", label: "Acompte reçu (€)", kind: "money" },
    {
      key: "rate_override",
      label: "Prix par nuit imposé (€)",
      kind: "money",
      hint: "Vide = grille des saisons",
    },
    {
      key: "security_deposit",
      label: "Caution (€)",
      kind: "money",
      hint: "Vide = caution de l'hébergement",
    },
    { key: "security_deposit_status", label: "Caution", kind: "select", options: DEPOSIT_STATUSES },
    { key: "security_deposit_retained", label: "Caution retenue (€)", kind: "money" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  hotel_booking_extras: [
    {
      key: "booking_id",
      label: "Séjour",
      kind: "ref",
      ref: { table: "hotel_bookings", label: "ref" },
      required: true,
    },
    {
      key: "extra_id",
      label: "Prestation du catalogue",
      kind: "ref",
      ref: { table: "hotel_extras", label: "name" },
    },
    { key: "label", label: "Libellé", kind: "text", hint: "Rempli depuis le catalogue si vide" },
    {
      key: "quantity",
      label: "Quantité",
      kind: "number",
      hint: "Vide = calculée selon l'unité (nuits, personnes)",
    },
    {
      key: "unit_price",
      label: "Prix unitaire (€)",
      kind: "money",
      hint: "Vide = prix du catalogue",
    },
  ],
  hotel_housekeeping: [
    {
      key: "unit_id",
      label: "Hébergement",
      kind: "ref",
      ref: { table: "hotel_units", label: "name" },
      required: true,
    },
    {
      key: "booking_id",
      label: "Séjour lié",
      kind: "ref",
      ref: { table: "hotel_bookings", label: "ref" },
    },
    { key: "planned_on", label: "Date", kind: "date", required: true },
    { key: "kind", label: "Intervention", kind: "select", options: HOUSEKEEPING_KINDS },
    { key: "time_slot", label: "Horaire", kind: "text", hint: "Ex. 10:15 – 12:30" },
    { key: "linen", label: "Linge changé", kind: "text" },
    { key: "status", label: "Contrôle", kind: "select", options: HOUSEKEEPING_STATUSES },
    { key: "restock_notes", label: "Observation / réassort", kind: "textarea" },
    { key: "staff", label: "Intervenant(e)", kind: "text" },
  ],
  hotel_checks: [
    {
      key: "booking_id",
      label: "Séjour",
      kind: "ref",
      ref: { table: "hotel_bookings", label: "ref" },
      required: true,
    },
    { key: "kind", label: "Type", kind: "select", options: CHECK_KINDS, required: true },
    { key: "done_on", label: "Date", kind: "date", required: true },
    { key: "condition", label: "État du logement", kind: "select", options: CHECK_CONDITIONS },
    { key: "keys", label: "Clés / badges / codes", kind: "text" },
    {
      key: "decision",
      label: "Décision (caution)",
      kind: "text",
      hint: "Ex. caution libérée, retenue de 80 €",
    },
    { key: "notes", label: "Observations", kind: "textarea" },
  ],
  hotel_supplies: [
    { key: "name", label: "Article", kind: "text", required: true },
    { key: "unit", label: "Unité", kind: "text" },
    { key: "initial_stock", label: "Stock initial", kind: "number" },
    { key: "purchased", label: "Quantité achetée", kind: "number" },
    { key: "used", label: "Quantité utilisée", kind: "number" },
    { key: "lost", label: "Pertes / casse", kind: "number" },
    { key: "min_threshold", label: "Seuil minimum", kind: "number" },
  ],
  hotel_calendar_links: [
    {
      key: "unit_id",
      label: "Hébergement",
      kind: "ref",
      ref: { table: "hotel_units", label: "name" },
      required: true,
    },
    {
      key: "channel_id",
      label: "Plateforme",
      kind: "ref",
      ref: { table: "hotel_channels", label: "name" },
      required: true,
    },
    {
      key: "url",
      label: "Lien du calendrier de la plateforme (iCal)",
      kind: "text",
      required: true,
      hint: "Airbnb : Calendrier → Disponibilités → Synchroniser les calendriers → Exporter. Booking.com : Tarifs et disponibilités → Synchroniser les calendriers. Commence par https:// ou webcal://",
    },
    {
      key: "import_blocked",
      label: "Importer aussi les dates bloquées à la main",
      kind: "bool",
      hint: "Décoché par défaut : évite les boucles entre plateformes",
    },
    { key: "active", label: "Synchronisation active", kind: "bool" },
  ],
  hotel_message_templates: [
    { key: "name", label: "Nom du modèle", kind: "text", required: true },
    { key: "moment", label: "Moment d'envoi", kind: "select", options: MESSAGE_MOMENTS },
    { key: "subject", label: "Objet", kind: "text" },
    {
      key: "body",
      label: "Message",
      kind: "textarea",
      hint: "Variables : {voyageur} {hebergement} {arrivee} {depart} {total} {checkin} {checkout} {etablissement} {ref}",
    },
  ],
};

/** Colonnes « not null » avec une valeur par défaut : un champ vide n'y envoie jamais null. */
export const HOTEL_DEFAULTS: Partial<Record<HotelTable, Record<string, HotelCell>>> = {
  hotel_units: { capacity: 2, base_rate: 0, cleaning_fee: 0, min_nights: 1 },
  hotel_seasons: { priority: 1 },
  hotel_channels: { commission_rate: 0 },
  hotel_extras: { price: 0 },
  hotel_bookings: { adults: 2, children: 0, deposit_paid: 0, security_deposit_retained: 0 },
  hotel_supplies: { initial_stock: 0, purchased: 0, used: 0, lost: 0, min_threshold: 0 },
};

/** Valeurs proposées à la création d'un établissement (modifiables). Commissions indicatives, à ajuster à vos contrats. */
export const DEFAULT_CHANNELS: {
  name: string;
  commission_rate: number;
  collects_tourist_tax: boolean;
  collects_payment?: boolean;
}[] = [
  { name: "Direct (site web / téléphone)", commission_rate: 0, collects_tourist_tax: false },
  { name: "Airbnb", commission_rate: 0.15, collects_tourist_tax: true, collects_payment: true },
  { name: "Booking.com", commission_rate: 0.17, collects_tourist_tax: false },
  { name: "Abritel / VRBO", commission_rate: 0.08, collects_tourist_tax: false, collects_payment: true },
  { name: "Expedia", commission_rate: 0.18, collects_tourist_tax: false, collects_payment: true },
  { name: "Gîtes de France / Clévacances", commission_rate: 0.15, collects_tourist_tax: false },
  { name: "Comité d'entreprise", commission_rate: 0, collects_tourist_tax: false },
  {
    name: "Partenaire local / office de tourisme",
    commission_rate: 0.1,
    collects_tourist_tax: false,
  },
];
export const DEFAULT_EXTRAS: { name: string; price: number; unit: (typeof EXTRA_UNITS)[number] }[] =
  [
    { name: "Petit-déjeuner artisanal", price: 12, unit: "par personne et par nuit" },
    { name: "Kit linge additionnel", price: 15, unit: "par séjour" },
    { name: "Bain nordique / spa privatif", price: 40, unit: "par séjour" },
    { name: "Panier terroir d'accueil", price: 35, unit: "par séjour" },
    { name: "Départ tardif (late check-out)", price: 25, unit: "par séjour" },
    { name: "Location vélo / VTT", price: 15, unit: "par nuit" },
    { name: "Bois de chauffage / poêle", price: 15, unit: "par séjour" },
    { name: "Animal de compagnie", price: 10, unit: "par nuit" },
    { name: "Ménage quotidien optionnel", price: 30, unit: "par nuit" },
    { name: "Lit bébé / chaise haute", price: 0, unit: "par séjour" },
  ];
export const DEFAULT_TEMPLATES: {
  name: string;
  moment: (typeof MESSAGE_MOMENTS)[number];
  subject: string;
  body: string;
}[] = [
  {
    name: "Confirmation & bienvenue",
    moment: "J-7 avant l'arrivée",
    subject: "Confirmation de votre réservation {ref} — {etablissement}",
    body: "Bonjour {voyageur},\n\nNous avons le plaisir de confirmer votre séjour dans « {hebergement} » du {arrivee} au {depart}.\nMontant total : {total}.\nL'arrivée se fait à partir de {checkin}, le départ avant {checkout}.\n\nÀ très bientôt,\n{etablissement}",
  },
  {
    name: "Accès au logement & consignes d'arrivée",
    moment: "Jour d'arrivée",
    subject: "Votre arrivée aujourd'hui : accès, clés et Wi-Fi",
    body: "Bonjour {voyageur},\n\nVotre hébergement « {hebergement} » est prêt. Vous pouvez arriver à partir de {checkin}.\nLe code de la boîte à clés et le Wi-Fi vous sont rappelés sur place.\n\nBon séjour,\n{etablissement}",
  },
  {
    name: "Merci & avis",
    moment: "Après le départ",
    subject: "Merci pour votre séjour, {voyageur}",
    body: "Bonjour {voyageur},\n\nMerci d'avoir séjourné dans « {hebergement} ». Votre avis nous aide beaucoup : quelques mots suffisent.\n\nAu plaisir de vous accueillir à nouveau,\n{etablissement}",
  },
];

/** Remplace les variables d'un modèle de message. */
export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m: string, k: string) => vars[k] ?? m);
}

/** Statut de stock (classeur : 🔴 À commander sous le seuil). */
export const supplyStatus = (stock: number, min: number) =>
  stock <= 0 ? "Rupture" : stock <= min ? "À commander" : "OK";

/* ---------- Personnalisation selon les activités cochées (obligatoires au démarrage) ---------- */

export type HotelProfile = {
  /** Libellé affiché sous « LENK OS » dans le menu. */
  label: string;
  /** Onglets masqués (jamais s'ils contiennent déjà des données : voir `hiddenUnlessUsed`). */
  hidden: string[];
  /** Onglets renommés pour coller au métier. */
  rename: Record<string, string>;
  /** Onglets remontés en tête de leur pôle, dans cet ordre. */
  first: string[];
  /** Familles de prestations proposées par défaut à la création de l'établissement. */
  extraFamilies: ("repas" | "nature" | "confort" | "groupe")[];
};

const SERVICE = ["hotel", "residence", "chambres_hotes", "table_hotes"];
const GROUPS = ["gite_groupe", "evenementiel"];
const NATURE = ["gite", "insolite", "camping"];

/**
 * Un petit hôtel, un gîte et des chambres d'hôtes ne demandent pas les mêmes compétences : le menu s'adapte aux
 * activités cochées. « Toutes activités » (ou aucune) = menu complet. Plusieurs activités = union des besoins.
 */
export function hotelProfile(tradeKeys: readonly string[] | null | undefined): HotelProfile {
  const keys = (tradeKeys ?? []).filter(Boolean);
  const all = !keys.length || keys.includes("tous");
  const has = (list: string[]) => all || keys.some((k) => list.includes(k));
  const hotel = !all && keys.some((k) => k === "hotel" || k === "residence");
  const chambres = !all && keys.some((k) => k === "chambres_hotes" || k === "table_hotes");
  const onlyRental = !all && keys.every((k) => k === "location_saisonniere");
  const single = keys.length === 1 && !all;
  const LABELS: Record<string, string> = {
    gite: "Gîte & meublé de tourisme",
    chambres_hotes: "Chambres d'hôtes",
    location_saisonniere: "Location saisonnière",
    hotel: "Petit hôtel",
    gite_groupe: "Gîte de groupe",
    insolite: "Hébergement insolite",
    camping: "Camping",
    residence: "Résidence de tourisme",
    table_hotes: "Table d'hôtes",
    evenementiel: "Lieu de réception",
  };
  const rename: Record<string, string> = {};
  const first: string[] = [];
  if (hotel || chambres) rename["/logements"] = "Chambres & hébergements";
  if (chambres) rename["/extras-sejours"] = "Petits-déjeuners & extras";
  if (keys.some((k) => GROUPS.includes(k))) rename["/prestations"] = "Prestations & privatisations";
  if (hotel) {
    rename["/arrivees-departs"] = "Réception : arrivées, départs & cautions";
    rename["/menage"] = "Ménage & recouches";
    first.push("/arrivees-departs");
  }
  if (!all && keys.some((k) => NATURE.includes(k) || k === "location_saisonniere") && !hotel) {
    rename["/arrivees-departs"] = "États des lieux, clés & cautions";
  }
  if (has(SERVICE) || has(GROUPS)) first.push("/prestations");
  const families: HotelProfile["extraFamilies"] = all
    ? ["repas", "nature", "confort", "groupe"]
    : [
        ...(has(SERVICE) ? (["repas"] as const) : []),
        ...(has(NATURE) ? (["nature"] as const) : []),
        ...(onlyRental ? [] : (["confort"] as const)),
        ...(has(GROUPS) ? (["groupe", "repas"] as const) : []),
      ];
  return {
    label: all
      ? "Hôtellerie & gîtes"
      : single
        ? (LABELS[keys[0]!] ?? "Hôtellerie & gîtes")
        : "Hébergement multi-activités",
    hidden: onlyRental ? ["/extras-sejours", "/prestations"] : [],
    rename,
    first,
    extraFamilies: [...new Set(families)],
  };
}

/** Famille de chaque prestation proposée par défaut (pour ne proposer que ce qui sert au métier). */
export const EXTRA_FAMILY: Record<string, HotelProfile["extraFamilies"][number]> = {
  "Petit-déjeuner artisanal": "repas",
  "Panier terroir d'accueil": "repas",
  "Bain nordique / spa privatif": "nature",
  "Location vélo / VTT": "nature",
  "Bois de chauffage / poêle": "nature",
  "Kit linge additionnel": "confort",
  "Départ tardif (late check-out)": "confort",
  "Animal de compagnie": "confort",
  "Ménage quotidien optionnel": "confort",
  "Lit bébé / chaise haute": "confort",
};
export const GROUP_EXTRAS: { name: string; price: number; unit: (typeof EXTRA_UNITS)[number] }[] = [
  { name: "Privatisation de la salle commune", price: 250, unit: "par séjour" },
  { name: "Dîner de groupe (menu terroir)", price: 32, unit: "par personne" },
];
