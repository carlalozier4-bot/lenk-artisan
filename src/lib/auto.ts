/**
 * LENK OS Automobile : description des modules métier du négoce VO (champs, listes) et calculs purs,
 * calqués sur le classeur « LENK OS ERP — Négoce Automobile & VO ». Partagé entre le serveur et l'écran.
 */

export type AutoTable =
  | "auto_parties"
  | "auto_vehicles"
  | "auto_costs"
  | "auto_sales"
  | "auto_siv"
  | "auto_warranties"
  | "auto_consignments"
  | "auto_test_drives"
  | "auto_listings"
  | "auto_leads"
  | "auto_fleet"
  | "auto_mandates"
  | "auto_customer_vehicles"
  | "auto_garage_cars"
  | "auto_waste"
  | "auto_loans"
  | "auto_rentals"
  | "auto_partners";

export const AUTO_TABLES: readonly AutoTable[] = [
  "auto_parties",
  "auto_vehicles",
  "auto_costs",
  "auto_sales",
  "auto_siv",
  "auto_warranties",
  "auto_consignments",
  "auto_test_drives",
  "auto_listings",
  "auto_leads",
  "auto_fleet",
  "auto_mandates",
  "auto_customer_vehicles",
  "auto_garage_cars",
  "auto_waste",
  "auto_loans",
  "auto_rentals",
  "auto_partners",
];
export const isAutoTable = (v: unknown): v is AutoTable =>
  typeof v === "string" && (AUTO_TABLES as readonly string[]).includes(v);

export type AutoCell = string | number | boolean | null;
export type AutoKey =
  | "_warnings"
  | "account_number"
  | "amount"
  | "api_status"
  | "appointment_id"
  | "back_on"
  | "bsd_ref"
  | "car_id"
  | "channel"
  | "collected_on"
  | "collector"
  | "condition_in"
  | "condition_out"
  | "contact"
  | "daily_rate"
  | "days"
  | "due_back_on"
  | "fuel_in"
  | "fuel_out"
  | "hazardous"
  | "ordering"
  | "other_fees"
  | "out_on"
  | "paid"
  | "quantity"
  | "stored_on"
  | "unit"
  | "usage"
  | "website"
  | "address"
  | "amount_ttc"
  | "ants_ref"
  | "asking_price"
  | "budget"
  | "budget_max"
  | "buyer_id"
  | "buyer_identity"
  | "buyer_name"
  | "cash_amount"
  | "cash_limit"
  | "cfp_rate"
  | "city"
  | "claim_notes"
  | "client_id"
  | "client_name"
  | "commission_mode"
  | "commission_value"
  | "company_id"
  | "contacts"
  | "contract"
  | "contract_ends_on"
  | "cost_price"
  | "created_at"
  | "ct_date"
  | "customer_id"
  | "customer_name"
  | "deposit"
  | "depositor_id"
  | "depositor_name"
  | "description"
  | "details"
  | "done_on"
  | "driven_on"
  | "driver"
  | "due_on"
  | "email"
  | "ends_on"
  | "energy"
  | "entry_date"
  | "entry_kind"
  | "fee_mode"
  | "fee_value"
  | "fees"
  | "first_registration"
  | "gearbox"
  | "gross_margin"
  | "id_document"
  | "insurance_ends_on"
  | "invoice_id"
  | "kind"
  | "km_in"
  | "km_out"
  | "legal_mention"
  | "legal_status"
  | "license_checked"
  | "license_number"
  | "make"
  | "max_mileage"
  | "mileage"
  | "min_year"
  | "model"
  | "monthly_fee"
  | "months"
  | "name"
  | "net_margin"
  | "net_price"
  | "next_action_on"
  | "next_ct_on"
  | "next_service_on"
  | "notes"
  | "op_type"
  | "outcome"
  | "paid_on"
  | "payment_mode"
  | "payment_status"
  | "phone"
  | "plate"
  | "platform"
  | "police_receipt"
  | "price"
  | "provider"
  | "published_on"
  | "purchase_payment"
  | "purchase_price"
  | "quote_validity_days"
  | "ref"
  | "relation"
  | "rotation_target_days"
  | "sale_date"
  | "sale_price"
  | "seller"
  | "showroom_address"
  | "signed_on"
  | "siv_fee"
  | "siv_status"
  | "sold_on"
  | "source"
  | "source_channel"
  | "starts_on"
  | "status"
  | "stock_alert_days"
  | "supplier_id"
  | "supplier_identity"
  | "supplier_invoice"
  | "time_slot"
  | "title"
  | "total_ttc"
  | "trade_in"
  | "trade_name"
  | "updated_at"
  | "url"
  | "urssaf_rate"
  | "vat_on_margin"
  | "vehicle_id"
  | "vehicle_price"
  | "vehicle_wanted"
  | "version"
  | "views"
  | "vin"
  | "w_plate"
  | "wanted_make"
  | "wanted_model"
  | "warranty"
  | "workshop_costs";
export type AutoRow = { id: string } & Partial<Record<AutoKey, AutoCell>>;
export const acell = (r: AutoRow | null | undefined, key: string): AutoCell | undefined =>
  r ? (r as unknown as Record<string, AutoCell>)[key] : undefined;

export type AutoFieldKind =
  "text" | "textarea" | "number" | "money" | "percent" | "date" | "select" | "ref" | "bool";
export type AutoField = {
  key: string;
  label: string;
  kind: AutoFieldKind;
  options?: readonly string[];
  ref?: { table: AutoTable; label: string };
  required?: boolean;
  hint?: string;
};

/* ---------- Listes (onglet Paramètres du classeur) ---------- */

export const ENTRY_KINDS = ["Achat VO", "Reprise VO", "Dépôt-vente", "Import UE"] as const;
export const VEHICLE_STATUSES = [
  "En transit / Arrivage",
  "En préparation atelier",
  "En stock - Dispo",
  "Réservé (Acompte)",
  "Vendu / Livré",
  "Annulé / Restitué",
] as const;
export const MAKES = [
  "Renault",
  "Peugeot",
  "Citroën",
  "Volkswagen",
  "Toyota",
  "Dacia",
  "BMW",
  "Audi",
  "Mercedes-Benz",
  "Ford",
  "Fiat",
  "Nissan",
  "Hyundai",
  "Kia",
  "Opel",
  "Skoda",
  "Seat",
  "Tesla",
  "Autre",
] as const;
export const ENERGIES = [
  "Essence",
  "Diesel",
  "Hybride",
  "Hybride rechargeable",
  "Électrique",
  "GPL",
  "Bioéthanol E85",
  "Hydrogène",
] as const;
export const GEARBOXES = ["Manuelle", "Automatique", "Séquentielle"] as const;
export const WARRANTIES = [
  "Garantie Légale 3 mois (M/B)",
  "Extension 6 mois (M/B/Pont)",
  "Extension 12 mois Complète",
  "Garantie Constructeur restante",
  "Sans extension (Vente marchand)",
] as const;
export const WARRANTY_MONTHS: Record<string, number> = {
  "Garantie Légale 3 mois (M/B)": 3,
  "Extension 6 mois (M/B/Pont)": 6,
  "Extension 12 mois Complète": 12,
  "Garantie Constructeur restante": 12,
  "Sans extension (Vente marchand)": 0,
};
export const WORKSHOP_KINDS = [
  "Contrôle technique (CT)",
  "Vidange & révision mécanique",
  "Pneumatiques (train AV/AR)",
  "Freinage (plaquettes / disques)",
  "Carrosserie & peinture",
  "Nettoyage & valeting pro",
  "Recharge climatisation",
  "Batterie & alternateur",
  "Distribution (courroie / pompe)",
  "Parallélisme & géométrie",
  "Pare-brise / vitrage",
  "Diagnostic électronique",
  "Lustrage carrosserie",
  "Éclairage / ampoules",
  "Transport / convoyage",
  "Autre",
] as const;
export const SIV_KINDS = [
  "Déclaration d'achat (DA)",
  "Changement de titulaire (carte grise)",
  "Certificat de non-gage (CSA)",
  "CPI WW provisoire",
  "Déclaration de cession",
  "Fiche d'identification véhicule",
  "Plaques d'immatriculation",
  "Quitus fiscal (import)",
  "Certificat de conformité (COC)",
] as const;
export const SIV_STATUSES = ["À faire", "En cours", "Validée", "Refusée"] as const;
export const PAYMENT_MODES = [
  "Virement bancaire",
  "Virement instantané",
  "Chèque de banque",
  "Carte bancaire",
  "Espèces (max 1 000 €)",
  "Financement / crédit",
] as const;
export const SOURCE_CHANNELS = [
  "Particulier (CtoB)",
  "Enchères pro (BCA / Alcopa)",
  "Reprise client",
  "Concessionnaire / BtoB",
  "Leboncoin Pro",
  "La Centrale",
  "Import Allemagne / UE",
  "Site internet pro",
  "Réseau d'apporteurs",
  "Bouche à oreille",
] as const;
export const OP_TYPES = [
  "Bon de commande",
  "Acompte réservation",
  "Vente VO",
  "Facture frais SIV",
] as const;
export const SALE_STATUSES = ["En attente", "Acompte reçu", "Payée", "Annulée"] as const;
export const PARTY_RELATIONS = [
  "Acquéreur VO",
  "Cédant particulier",
  "Fournisseur pro",
  "Prestataire atelier",
  "Apporteur d'affaires",
  "Client atelier",
] as const;
export const LEGAL_STATUSES = ["Particulier", "Professionnel"] as const;

/* ---------- Volet Garage (mécanique, carrosserie) ---------- */

export const GARAGE_CAR_USAGES = ["Courtoisie", "Location", "Courtoisie et location"] as const;
export const GARAGE_CAR_STATUSES = ["Disponible", "Prêté", "Loué", "Immobilisé"] as const;
export const WASTE_KINDS = [
  "Huiles usagées",
  "Filtres à huile",
  "Batteries au plomb",
  "Liquide de frein",
  "Liquide de refroidissement",
  "Solvants, peintures et diluants",
  "Aérosols",
  "Chiffons et absorbants souillés",
  "Pneus usagés",
  "Pièces métalliques et ferraille",
  "Pare-chocs et plastiques",
  "Vitrages",
  "Autre",
] as const;
export const WASTE_UNITS = ["L", "kg", "unités"] as const;
export const WASTE_STATUSES = ["Stocké", "Enlèvement demandé", "Enlevé"] as const;
export const LOAN_STATUSES = ["En cours", "Rendu"] as const;
export const FUEL_LEVELS = ["Vide", "1/4", "1/2", "3/4", "Plein"] as const;
export const RENTAL_STATUSES = ["Réservée", "En cours", "Terminée", "Annulée"] as const;
export const RENTAL_CHANNELS = [
  "Direct",
  "Site du garage",
  "Téléphone",
  "Plateforme en ligne",
  "Assurance / assistance",
] as const;
export const PARTNER_KINDS = [
  "Pièces",
  "Peinture & ingrédients",
  "Pneus",
  "Lubrifiants",
  "Outillage",
  "Dépannage / remorquage",
  "Assurance",
  "Expert",
  "Collecte des déchets",
  "Autre",
] as const;
export const PARTNER_ORDERING = ["Site web", "Téléphone", "TecCom / EDI", "API"] as const;
export const PARTNER_API_STATUSES = ["Non connecté", "Demande en cours", "Connecté"] as const;
export const COST_STATUSES = ["À payer", "Payé"] as const;
export const WARRANTY_STATUSES = ["Active", "Expirée", "Sinistre en cours", "Clôturée"] as const;
export const CONSIGNMENT_STATUSES = ["En cours", "Vendu", "Restitué", "Expiré"] as const;
export const FEE_MODES = ["Forfait", "Pourcentage"] as const;
export const TEST_DRIVE_OUTCOMES = ["Prévu", "Réalisé", "Annulé", "Intéressé", "Commande"] as const;
export const LISTING_PLATFORMS = [
  "Leboncoin",
  "La Centrale",
  "L'argus",
  "AutoScout24",
  "ParuVendu",
  "Site internet",
  "Facebook Marketplace",
  "Autre",
] as const;
export const LISTING_STATUSES = ["Brouillon", "Publiée", "Retirée"] as const;
export const LEAD_STATUSES = ["Nouveau", "À relancer", "Essai prévu", "Commande", "Perdu"] as const;
export const LEAD_SOURCES = [
  "Leboncoin",
  "La Centrale",
  "Site internet",
  "Téléphone",
  "Passage au showroom",
  "Recommandation",
  "Réseaux sociaux",
  "Autre",
] as const;
export const FLEET_CONTRACTS = [
  "Propriété",
  "LLD",
  "LOA",
  "Crédit-bail",
  "Location courte durée",
] as const;
export const FLEET_STATUSES = ["Actif", "À renouveler", "Restitué", "Vendu"] as const;
export const MANDATE_KINDS = ["Recherche", "Vente", "Import", "Accompagnement achat"] as const;
export const MANDATE_STATUSES = ["En cours", "Véhicule trouvé", "Livré", "Annulé"] as const;

/* ---------- Champs des formulaires ---------- */

export const AUTO_FIELDS: Record<AutoTable, AutoField[]> = {
  auto_parties: [
    { key: "name", label: "Nom & prénom / raison sociale", kind: "text", required: true },
    {
      key: "relation",
      label: "Type de relation",
      kind: "select",
      options: PARTY_RELATIONS,
      required: true,
    },
    { key: "legal_status", label: "Statut", kind: "select", options: LEGAL_STATUSES },
    {
      key: "id_document",
      label: "Justificatif d'identité / SIRET",
      kind: "text",
      hint: "Obligatoire au livre de police pour un cédant : nature, numéro, date et autorité de délivrance",
    },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "email", label: "E-mail", kind: "text" },
    { key: "address", label: "Adresse", kind: "text" },
    { key: "city", label: "Ville (département)", kind: "text" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_vehicles: [
    {
      key: "entry_kind",
      label: "Type d'entrée",
      kind: "select",
      options: ENTRY_KINDS,
      required: true,
    },
    { key: "entry_date", label: "Date d'entrée", kind: "date", required: true },
    { key: "plate", label: "Immatriculation", kind: "text", hint: "Ex. FJ-842-EK" },
    {
      key: "vin",
      label: "Numéro VIN",
      kind: "text",
      hint: "17 caractères (case E de la carte grise)",
    },
    { key: "make", label: "Marque", kind: "select", options: MAKES, required: true },
    { key: "model", label: "Modèle", kind: "text", required: true, hint: "Ex. Clio V" },
    { key: "version", label: "Version / finition", kind: "text", hint: "Ex. 1.0 TCe 100 Intens" },
    { key: "first_registration", label: "Date de 1re mise en circulation", kind: "date" },
    { key: "mileage", label: "Kilométrage", kind: "number" },
    { key: "energy", label: "Énergie", kind: "select", options: ENERGIES },
    { key: "gearbox", label: "Boîte", kind: "select", options: GEARBOXES },
    { key: "source_channel", label: "Canal d'achat", kind: "select", options: SOURCE_CHANNELS },
    {
      key: "supplier_id",
      label: "Fournisseur / cédant (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "supplier_identity",
      label: "Identité & justificatif du vendeur",
      kind: "text",
      hint: "Repris du fichier tiers si laissé vide. Ex. Martin Thomas (CNI 1904…)",
    },
    {
      key: "purchase_payment",
      label: "Règlement de l'achat",
      kind: "select",
      options: PAYMENT_MODES,
    },
    { key: "purchase_price", label: "Prix d'achat (€)", kind: "money", required: true },
    { key: "asking_price", label: "Prix de vente affiché TTC (€)", kind: "money" },
    { key: "status", label: "Statut", kind: "select", options: VEHICLE_STATUSES, required: true },
    {
      key: "ct_date",
      label: "Date du dernier contrôle technique",
      kind: "date",
      hint: "Moins de 6 mois à la vente pour un véhicule de plus de 4 ans",
    },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_costs: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    { key: "done_on", label: "Date", kind: "date", required: true },
    {
      key: "kind",
      label: "Type de frais / prestation",
      kind: "select",
      options: WORKSHOP_KINDS,
      required: true,
    },
    { key: "provider", label: "Prestataire / fournisseur", kind: "text" },
    { key: "supplier_invoice", label: "N° facture fournisseur", kind: "text" },
    { key: "amount_ttc", label: "Montant TTC (€)", kind: "money", required: true },
    { key: "payment_status", label: "Règlement", kind: "select", options: COST_STATUSES },
    { key: "details", label: "Détail des travaux", kind: "textarea" },
  ],
  auto_sales: [
    {
      key: "op_type",
      label: "Type d'opération",
      kind: "select",
      options: OP_TYPES,
      required: true,
    },
    { key: "sold_on", label: "Date", kind: "date", required: true },
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    {
      key: "buyer_id",
      label: "Acquéreur (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "buyer_name",
      label: "Nom affiché",
      kind: "text",
      hint: "Rempli avec l'acquéreur choisi si laissé vide",
    },
    {
      key: "vehicle_price",
      label: "Prix du véhicule TTC (€)",
      kind: "money",
      hint: "Vide = prix affiché du véhicule",
    },
    {
      key: "siv_fee",
      label: "Frais de dossier SIV (€)",
      kind: "money",
      hint: "Vide = forfait de vos réglages (90 € par défaut)",
    },
    { key: "deposit", label: "Acompte reçu (€)", kind: "money" },
    { key: "payment_mode", label: "Mode de règlement", kind: "select", options: PAYMENT_MODES },
    {
      key: "cash_amount",
      label: "Dont espèces (€)",
      kind: "money",
      hint: "Plafond légal : 1 000 € pour un particulier résident",
    },
    { key: "warranty", label: "Garantie commerciale", kind: "select", options: WARRANTIES },
    { key: "status", label: "Statut", kind: "select", options: SALE_STATUSES, required: true },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_siv: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    { key: "kind", label: "Démarche", kind: "select", options: SIV_KINDS, required: true },
    {
      key: "due_on",
      label: "Échéance",
      kind: "date",
      hint: "Déclaration d'achat : calculée seule (entrée + 15 jours)",
    },
    { key: "done_on", label: "Faite le", kind: "date" },
    { key: "status", label: "Statut", kind: "select", options: SIV_STATUSES },
    { key: "ants_ref", label: "N° de dossier ANTS / SIV", kind: "text" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_warranties: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    { key: "kind", label: "Garantie", kind: "select", options: WARRANTIES, required: true },
    { key: "starts_on", label: "Début (date de livraison)", kind: "date", required: true },
    {
      key: "months",
      label: "Durée (mois)",
      kind: "number",
      hint: "Vide = durée de la garantie choisie",
    },
    { key: "status", label: "Statut", kind: "select", options: WARRANTY_STATUSES },
    { key: "claim_notes", label: "Sinistres & interventions", kind: "textarea" },
  ],
  auto_consignments: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
    },
    {
      key: "depositor_id",
      label: "Déposant (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "depositor_name",
      label: "Nom du déposant affiché",
      kind: "text",
      hint: "Rempli avec le tiers choisi si laissé vide",
    },
    { key: "signed_on", label: "Contrat signé le", kind: "date", required: true },
    {
      key: "ends_on",
      label: "Fin du mandat de dépôt",
      kind: "date",
      hint: "Vide = 3 mois après la signature",
    },
    { key: "net_price", label: "Prix net revenant au déposant (€)", kind: "money", required: true },
    {
      key: "commission_mode",
      label: "Commission",
      kind: "select",
      options: FEE_MODES,
      required: true,
    },
    {
      key: "commission_value",
      label: "Montant (€) ou taux (%) de la commission",
      kind: "money",
      required: true,
    },
    {
      key: "fees",
      label: "Frais refacturés au déposant (€)",
      kind: "money",
      hint: "Préparation, contrôle technique, annonces…",
    },
    {
      key: "status",
      label: "Statut",
      kind: "select",
      options: CONSIGNMENT_STATUSES,
      required: true,
    },
    { key: "paid_on", label: "Reversé au déposant le", kind: "date" },
    { key: "notes", label: "Conditions particulières", kind: "textarea" },
  ],
  auto_test_drives: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    {
      key: "customer_id",
      label: "Client (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "customer_name",
      label: "Nom du client",
      kind: "text",
      hint: "Rempli avec le tiers choisi si laissé vide",
    },
    { key: "driven_on", label: "Date", kind: "date", required: true },
    { key: "time_slot", label: "Horaire", kind: "text", hint: "Ex. 14:00 – 14:45" },
    { key: "license_number", label: "N° de permis de conduire", kind: "text" },
    { key: "license_checked", label: "Permis vérifié (original, valide)", kind: "bool" },
    { key: "w_plate", label: "Carte W garage utilisée", kind: "text" },
    { key: "km_out", label: "Kilométrage au départ", kind: "number" },
    { key: "km_in", label: "Kilométrage au retour", kind: "number" },
    { key: "seller", label: "Vendeur accompagnant", kind: "text" },
    {
      key: "outcome",
      label: "Résultat",
      kind: "select",
      options: TEST_DRIVE_OUTCOMES,
      required: true,
    },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_listings: [
    {
      key: "vehicle_id",
      label: "Véhicule (N° de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
      required: true,
    },
    {
      key: "platform",
      label: "Plateforme",
      kind: "select",
      options: LISTING_PLATFORMS,
      required: true,
    },
    {
      key: "title",
      label: "Titre de l'annonce",
      kind: "text",
      hint: "Vide = proposé par l'IA avec « Rédiger avec l'IA »",
    },
    { key: "description", label: "Description", kind: "textarea" },
    {
      key: "price",
      label: "Prix affiché TTC (€)",
      kind: "money",
      hint: "Vide = prix affiché du véhicule",
    },
    { key: "status", label: "Statut", kind: "select", options: LISTING_STATUSES, required: true },
    { key: "published_on", label: "Publiée le", kind: "date" },
    { key: "url", label: "Lien de l'annonce", kind: "text" },
    { key: "views", label: "Vues", kind: "number" },
    { key: "contacts", label: "Contacts reçus", kind: "number" },
  ],
  auto_leads: [
    { key: "name", label: "Nom du prospect", kind: "text", required: true },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "email", label: "E-mail", kind: "text" },
    { key: "source", label: "Provenance", kind: "select", options: LEAD_SOURCES },
    { key: "wanted_make", label: "Marque recherchée", kind: "select", options: MAKES },
    { key: "wanted_model", label: "Modèle recherché", kind: "text" },
    { key: "energy", label: "Énergie", kind: "select", options: ENERGIES },
    { key: "gearbox", label: "Boîte", kind: "select", options: GEARBOXES },
    { key: "budget_max", label: "Budget maximum TTC (€)", kind: "money" },
    { key: "max_mileage", label: "Kilométrage maximum", kind: "number" },
    { key: "min_year", label: "Année minimum", kind: "number" },
    { key: "trade_in", label: "Véhicule à reprendre", kind: "bool" },
    { key: "status", label: "Statut", kind: "select", options: LEAD_STATUSES, required: true },
    { key: "next_action_on", label: "Prochaine relance", kind: "date" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_fleet: [
    {
      key: "client_id",
      label: "Client (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "client_name",
      label: "Nom du client affiché",
      kind: "text",
      hint: "Rempli avec le tiers choisi si laissé vide",
    },
    { key: "plate", label: "Immatriculation", kind: "text", required: true },
    { key: "vin", label: "Numéro VIN", kind: "text" },
    { key: "make", label: "Marque", kind: "select", options: MAKES },
    { key: "model", label: "Modèle", kind: "text" },
    { key: "driver", label: "Conducteur", kind: "text" },
    { key: "contract", label: "Contrat", kind: "select", options: FLEET_CONTRACTS, required: true },
    { key: "contract_ends_on", label: "Fin du contrat", kind: "date" },
    { key: "mileage", label: "Kilométrage actuel", kind: "number" },
    { key: "next_service_on", label: "Prochain entretien", kind: "date" },
    { key: "next_ct_on", label: "Prochain contrôle technique", kind: "date" },
    { key: "insurance_ends_on", label: "Échéance assurance", kind: "date" },
    { key: "monthly_fee", label: "Honoraires de gestion (€ / mois)", kind: "money" },
    { key: "status", label: "Statut", kind: "select", options: FLEET_STATUSES, required: true },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_mandates: [
    {
      key: "kind",
      label: "Type de mandat",
      kind: "select",
      options: MANDATE_KINDS,
      required: true,
    },
    {
      key: "client_id",
      label: "Client mandant (fichier tiers)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "client_name",
      label: "Nom du client affiché",
      kind: "text",
      hint: "Rempli avec le tiers choisi si laissé vide",
    },
    { key: "signed_on", label: "Mandat signé le", kind: "date", required: true },
    { key: "ends_on", label: "Fin du mandat", kind: "date" },
    { key: "vehicle_wanted", label: "Véhicule recherché / à vendre", kind: "textarea" },
    { key: "budget", label: "Budget ou prix visé TTC (€)", kind: "money" },
    { key: "fee_mode", label: "Honoraires", kind: "select", options: FEE_MODES, required: true },
    {
      key: "fee_value",
      label: "Montant (€) ou taux (%) des honoraires",
      kind: "money",
      required: true,
    },
    { key: "deposit", label: "Acompte versé par le client (€)", kind: "money" },
    {
      key: "vehicle_id",
      label: "Véhicule trouvé (livre de police)",
      kind: "ref",
      ref: { table: "auto_vehicles", label: "ref" },
    },
    { key: "status", label: "Statut", kind: "select", options: MANDATE_STATUSES, required: true },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_customer_vehicles: [
    {
      key: "client_id",
      label: "Client (fichier clients)",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
      required: true,
    },
    { key: "plate", label: "Immatriculation", kind: "text", required: true },
    { key: "vin", label: "Numéro VIN", kind: "text" },
    { key: "make", label: "Marque", kind: "select", options: MAKES },
    { key: "model", label: "Modèle", kind: "text" },
    { key: "version", label: "Version / motorisation", kind: "text" },
    { key: "energy", label: "Énergie", kind: "select", options: ENERGIES },
    { key: "first_registration", label: "1re mise en circulation", kind: "date" },
    { key: "mileage", label: "Kilométrage", kind: "number" },
    { key: "next_service_on", label: "Prochain entretien", kind: "date" },
    { key: "next_ct_on", label: "Prochain contrôle technique", kind: "date" },
    { key: "notes", label: "Historique / remarques", kind: "textarea" },
  ],
  auto_garage_cars: [
    { key: "plate", label: "Immatriculation", kind: "text", required: true },
    { key: "make", label: "Marque", kind: "select", options: MAKES },
    { key: "model", label: "Modèle", kind: "text" },
    { key: "usage", label: "Usage", kind: "select", options: GARAGE_CAR_USAGES, required: true },
    { key: "mileage", label: "Kilométrage", kind: "number" },
    {
      key: "daily_rate",
      label: "Tarif de location (€ / jour)",
      kind: "money",
      hint: "Repris automatiquement dans les locations",
    },
    {
      key: "status",
      label: "Statut",
      kind: "select",
      options: GARAGE_CAR_STATUSES,
      required: true,
    },
    { key: "insurance_ends_on", label: "Échéance assurance", kind: "date" },
    { key: "next_ct_on", label: "Prochain contrôle technique", kind: "date" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_waste: [
    { key: "kind", label: "Déchet", kind: "select", options: WASTE_KINDS, required: true },
    {
      key: "hazardous",
      label: "Déchet dangereux",
      kind: "bool",
      hint: "Huiles, filtres, batteries, liquides, solvants, aérosols : suivi par bordereau (Trackdéchets)",
    },
    { key: "quantity", label: "Quantité", kind: "number", required: true },
    { key: "unit", label: "Unité", kind: "select", options: WASTE_UNITS, required: true },
    { key: "stored_on", label: "Stocké le", kind: "date", required: true },
    { key: "status", label: "Statut", kind: "select", options: WASTE_STATUSES, required: true },
    { key: "collector", label: "Collecteur", kind: "text" },
    { key: "collected_on", label: "Enlevé le", kind: "date" },
    { key: "bsd_ref", label: "N° de bordereau (Trackdéchets) ou bon d'enlèvement", kind: "text" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_loans: [
    {
      key: "car_id",
      label: "Véhicule de courtoisie",
      kind: "ref",
      ref: { table: "auto_garage_cars", label: "plate" },
      required: true,
    },
    {
      key: "client_id",
      label: "Client",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "client_name",
      label: "Nom affiché",
      kind: "text",
      hint: "Rempli avec le client choisi",
    },
    { key: "out_on", label: "Prêté le", kind: "date", required: true },
    { key: "due_back_on", label: "Retour prévu le", kind: "date" },
    { key: "back_on", label: "Rendu le", kind: "date" },
    { key: "km_out", label: "Km au départ", kind: "number" },
    { key: "km_in", label: "Km au retour", kind: "number" },
    { key: "fuel_out", label: "Carburant au départ", kind: "select", options: FUEL_LEVELS },
    { key: "fuel_in", label: "Carburant au retour", kind: "select", options: FUEL_LEVELS },
    { key: "license_checked", label: "Permis vérifié", kind: "bool" },
    { key: "condition_out", label: "État au départ (rayures, chocs…)", kind: "textarea" },
    { key: "condition_in", label: "État au retour", kind: "textarea" },
    { key: "status", label: "Statut", kind: "select", options: LOAN_STATUSES, required: true },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_rentals: [
    {
      key: "car_id",
      label: "Véhicule loué",
      kind: "ref",
      ref: { table: "auto_garage_cars", label: "plate" },
      required: true,
    },
    {
      key: "client_id",
      label: "Locataire",
      kind: "ref",
      ref: { table: "auto_parties", label: "name" },
    },
    {
      key: "client_name",
      label: "Nom affiché",
      kind: "text",
      hint: "Rempli avec le client choisi",
    },
    { key: "starts_on", label: "Du", kind: "date", required: true },
    { key: "ends_on", label: "Au (inclus)", kind: "date", required: true },
    {
      key: "daily_rate",
      label: "Tarif (€ / jour)",
      kind: "money",
      hint: "Tarif du véhicule si laissé vide",
    },
    { key: "other_fees", label: "Frais en plus (km, carburant, nettoyage…) €", kind: "money" },
    { key: "deposit", label: "Caution (€)", kind: "money" },
    { key: "km_out", label: "Km au départ", kind: "number" },
    { key: "km_in", label: "Km au retour", kind: "number" },
    { key: "channel", label: "Canal", kind: "select", options: RENTAL_CHANNELS },
    { key: "status", label: "Statut", kind: "select", options: RENTAL_STATUSES, required: true },
    { key: "paid", label: "Payée", kind: "bool" },
    { key: "notes", label: "Remarques", kind: "textarea" },
  ],
  auto_partners: [
    { key: "name", label: "Nom", kind: "text", required: true },
    { key: "kind", label: "Type", kind: "select", options: PARTNER_KINDS, required: true },
    { key: "account_number", label: "N° de compte client", kind: "text" },
    { key: "contact", label: "Interlocuteur", kind: "text" },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "email", label: "E-mail", kind: "text" },
    { key: "website", label: "Site / espace pro (https://…)", kind: "text" },
    { key: "ordering", label: "Commande par", kind: "select", options: PARTNER_ORDERING },
    {
      key: "api_status",
      label: "Branchement au logiciel",
      kind: "select",
      options: PARTNER_API_STATUSES,
      hint: "Un branchement (API, TecCom) demande un accord avec le fournisseur",
    },
    { key: "notes", label: "Conditions, remises, délais", kind: "textarea" },
  ],
};

/** Colonnes « not null » avec une valeur par défaut : un champ vide n'y envoie jamais null. */
export const AUTO_DEFAULTS: Partial<Record<AutoTable, Record<string, AutoCell>>> = {
  auto_vehicles: { purchase_price: 0 },
  auto_costs: { amount_ttc: 0 },
  auto_sales: { deposit: 0, cash_amount: 0 },
  auto_consignments: { net_price: 0, commission_value: 0, fees: 0 },
  auto_mandates: { fee_value: 0, deposit: 0 },
  auto_waste: { quantity: 0 },
  auto_rentals: { other_fees: 0, deposit: 0 },
};

/* ---------- Réglages ---------- */

export type AutoSettings = {
  trade_name: string;
  police_receipt: string;
  showroom_address: string;
  siv_fee: number;
  vat_on_margin: boolean;
  urssaf_rate: number;
  cfp_rate: number;
  stock_alert_days: number;
  rotation_target_days: number;
  cash_limit: number;
  quote_validity_days: number;
  legal_mention: string;
  rate_mech_t1: number;
  rate_mech_t2: number;
  rate_mech_t3: number;
  rate_body: number;
  rate_paint: number;
  paint_ingredients_rate: number;
  garage_vat_rate: number;
  appointment_minutes: number;
  opening_hours: string;
  reminder_email: boolean;
  reminder_sms: boolean;
};
export const DEFAULT_AUTO_SETTINGS: AutoSettings = {
  trade_name: "",
  police_receipt: "",
  showroom_address: "",
  siv_fee: 90,
  vat_on_margin: true,
  urssaf_rate: 0.123,
  cfp_rate: 0.001,
  stock_alert_days: 60,
  rotation_target_days: 45,
  cash_limit: 1000,
  quote_validity_days: 15,
  legal_mention: "Régime particulier – Biens d'occasion – TVA sur la marge (art. 297 A du CGI)",
  rate_mech_t1: 60,
  rate_mech_t2: 70,
  rate_mech_t3: 85,
  rate_body: 60,
  rate_paint: 65,
  paint_ingredients_rate: 30,
  garage_vat_rate: 0.2,
  appointment_minutes: 60,
  opening_hours: "Lundi-vendredi 8h-12h / 14h-18h",
  reminder_email: true,
  reminder_sms: false,
};

/* ---------- Calculs (règles du classeur) ---------- */

const n = (v: unknown) => Number(v ?? 0) || 0;
const round2 = (v: number) => Math.round(v * 100) / 100;

/** TVA sur la marge (art. 297 A CGI) : marge brute TTC ÷ 1,2 × 20 %, jamais négative. */
export const vatOnMargin = (grossMargin: number, rate = 0.2) =>
  round2((Math.max(0, grossMargin) / (1 + rate)) * rate);

/** Jours passés en parc (jusqu'à la vente, sinon jusqu'à aujourd'hui). */
export function daysInStock(entry: unknown, sale: unknown, today = new Date()): number {
  if (!entry) return 0;
  const a = new Date(`${String(entry).slice(0, 10)}T00:00:00Z`).getTime();
  const b = sale
    ? new Date(`${String(sale).slice(0, 10)}T00:00:00Z`).getTime()
    : Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.round((b - a) / 86400000));
}

/** Âge du véhicule en années à une date (pour la règle du contrôle technique de moins de 6 mois). */
export function vehicleAgeYears(firstRegistration: unknown, at: Date = new Date()): number | null {
  if (!firstRegistration) return null;
  const d = new Date(`${String(firstRegistration).slice(0, 10)}T00:00:00Z`);
  return (at.getTime() - d.getTime()) / (365.25 * 86400000);
}

const sold = (v: AutoRow) => v.status === "Vendu / Livré";
const inStock = (v: AutoRow) => !["Vendu / Livré", "Annulé / Restitué"].includes(String(v.status));

export type AutoStats = {
  vehicles: number;
  inStock: number;
  preparing: number;
  reserved: number;
  sold: number;
  revenueVehicles: number;
  sivFees: number;
  revenue: number;
  grossMargin: number;
  workshopCosts: number;
  netMargin: number;
  avgNetMargin: number;
  netMarginRate: number;
  stockValue: number;
  avgPurchase: number;
  avgDaysToSell: number | null;
  vatOnMargin: number;
  urssaf: number;
  cfp: number;
  netProfit: number;
};

/** Indicateurs du tableau de bord (onglet « Tableau de Bord » du classeur), calculés depuis les données. */
export function autoStats(
  vehicles: AutoRow[],
  sales: AutoRow[],
  s: AutoSettings = DEFAULT_AUTO_SETTINGS,
): AutoStats {
  const done = vehicles.filter(sold);
  const revenueVehicles = done.reduce((t, v) => t + n(v.sale_price), 0);
  const paidSales = sales.filter((x) => x.status === "Payée" && x.op_type !== "Bon de commande");
  const sivFees = paidSales.reduce((t, x) => t + n(x.siv_fee), 0);
  const revenue = revenueVehicles + sivFees;
  const grossMargin = done.reduce((t, v) => t + n(v.gross_margin), 0);
  const netMargin = done.reduce((t, v) => t + n(v.net_margin), 0);
  const durations = done
    .filter((v) => v.sale_date)
    .map((v) => daysInStock(v.entry_date, v.sale_date));
  const vat = s.vat_on_margin ? vatOnMargin(grossMargin) : 0;
  const urssaf = round2(revenue * s.urssaf_rate);
  const cfp = round2(revenue * s.cfp_rate);
  return {
    vehicles: vehicles.length,
    inStock: vehicles.filter((v) => v.status === "En stock - Dispo").length,
    preparing: vehicles.filter((v) => v.status === "En préparation atelier").length,
    reserved: vehicles.filter((v) => v.status === "Réservé (Acompte)").length,
    sold: done.length,
    revenueVehicles,
    sivFees,
    revenue,
    grossMargin,
    workshopCosts: vehicles.reduce((t, v) => t + n(v.workshop_costs), 0),
    netMargin,
    avgNetMargin: done.length ? round2(netMargin / done.length) : 0,
    netMarginRate: revenueVehicles ? netMargin / revenueVehicles : 0,
    stockValue: vehicles.filter(inStock).reduce((t, v) => t + n(v.cost_price), 0),
    avgPurchase: vehicles.length
      ? round2(vehicles.reduce((t, v) => t + n(v.purchase_price), 0) / vehicles.length)
      : 0,
    avgDaysToSell: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null,
    vatOnMargin: vat,
    urssaf,
    cfp,
    netProfit: round2(netMargin - urssaf - cfp - vat),
  };
}

export type ComplianceAlert = { level: "danger" | "warning"; ref: string; message: string };

/** Contrôle & conformité : obligations du négoce VO vérifiées sur les données réelles. */
export function complianceAlerts(
  vehicles: AutoRow[],
  siv: AutoRow[],
  sales: AutoRow[],
  s: AutoSettings = DEFAULT_AUTO_SETTINGS,
  today = new Date(),
): ComplianceAlert[] {
  const out: ComplianceAlert[] = [];
  const t = today.toISOString().slice(0, 10);
  const refOf = (id: unknown) => String(vehicles.find((v) => v.id === id)?.ref ?? "—");
  for (const v of vehicles) {
    const ref = String(v.ref ?? "—");
    if (
      ["Achat VO", "Reprise VO", "Import UE"].includes(String(v.entry_kind)) &&
      !String(v.supplier_identity ?? "").trim() &&
      !v.supplier_id
    )
      out.push({
        level: "danger",
        ref,
        message: "Livre de police : identité et justificatif du vendeur manquants.",
      });
    if (!String(v.vin ?? "").trim())
      out.push({ level: "warning", ref, message: "Numéro VIN non renseigné." });
    if (inStock(v)) {
      const d = daysInStock(v.entry_date, null, today);
      if (d >= s.stock_alert_days)
        out.push({
          level: "warning",
          ref,
          message: `Immobilisé depuis ${d} jours (alerte à ${s.stock_alert_days} j).`,
        });
    }
    if (!sold(v) && !v.asking_price && inStock(v))
      out.push({ level: "warning", ref, message: "Prix de vente TTC non affiché." });
    const age = vehicleAgeYears(v.first_registration, today);
    if (age !== null && age > 4 && inStock(v)) {
      const ct = v.ct_date ? daysInStock(v.ct_date, null, today) : null;
      if (ct === null || ct > 183)
        out.push({
          level: "warning",
          ref,
          message:
            "Contrôle technique de moins de 6 mois requis pour vendre ce véhicule (plus de 4 ans).",
        });
    }
  }
  for (const d of siv) {
    if (["À faire", "En cours"].includes(String(d.status)) && d.due_on && String(d.due_on) < t)
      out.push({
        level: "danger",
        ref: refOf(d.vehicle_id),
        message: `${String(d.kind)} en retard (échéance ${String(d.due_on)}).`,
      });
  }
  for (const x of sales) {
    if (n(x.cash_amount) > s.cash_limit)
      out.push({
        level: "danger",
        ref: String(x.ref ?? "—"),
        message: `Paiement en espèces de ${n(x.cash_amount)} € au-dessus du plafond légal de ${s.cash_limit} €.`,
      });
  }
  return out;
}

/* ---------- Personnalisation selon les activités ---------- */

export type AutoProfile = { label: string; hidden: string[]; rename: Record<string, string> };

/** Onglets propres au négoce (achat-revente) : livre de police, ventes, carte grise… */
const NEGOCE_TABS = [
  "/livre-police",
  "/atelier",
  "/registre-achats",
  "/statistiques",
  "/prospects",
  "/essais",
  "/ventes",
  "/annonces",
  "/vip",
  "/demarches-siv",
  "/garanties",
];
/** Onglets communs aux garages (mécanique, carrosserie ou les deux). */
const GARAGE_TABS = [
  "/clients-atelier",
  "/vehicules-clients",
  "/vehicules-garage",
  "/prets-courtoisie",
  "/locations",
  "/dechets",
  "/partenaires",
];
/** Onglets ouverts par chaque activité. Un onglet reste visible si au moins une activité cochée l'ouvre. */
const TABS_BY_TRADE: Record<string, string[]> = {
  negoce_vo: NEGOCE_TABS,
  utilitaires: NEGOCE_TABS,
  deux_roues: NEGOCE_TABS,
  import_ue: [...NEGOCE_TABS, "/mandats"],
  // Le dépôt-vente n'achète pas : pas de registre des achats ni de déclaration d'achat.
  depot_vente: [...NEGOCE_TABS.filter((t) => t !== "/registre-achats"), "/depot-vente"],
  preparation: ["/atelier"],
  gestion_parc: ["/gestion-parc", "/mandats", "/vip"],
  garage_meca: [...GARAGE_TABS, "/agenda-mecanique", "/devis-mecanique"],
  garage_carrosserie: [...GARAGE_TABS, "/agenda-carrosserie", "/devis-carrosserie"],
  garage_mixte: [
    ...GARAGE_TABS,
    "/agenda-mecanique",
    "/devis-mecanique",
    "/agenda-carrosserie",
    "/devis-carrosserie",
  ],
};
/** Onglets qui dépendent de l'activité (les autres : atelier, factures, trésorerie… sont communs). */
export const ACTIVITY_TABS = [...new Set(Object.values(TABS_BY_TRADE).flat())];

/** Le menu s'adapte aux activités cochées ; « toutes activités » (ou aucune) = menu complet. */
export function autoProfile(tradeKeys: readonly string[] | null | undefined): AutoProfile {
  const keys = (tradeKeys ?? []).filter(Boolean);
  const all = !keys.length || keys.includes("tous");
  const LABELS: Record<string, string> = {
    negoce_vo: "Négoce automobile & VO",
    depot_vente: "Dépôt-vente automobile",
    import_ue: "Import de véhicules UE",
    utilitaires: "Négoce de véhicules utilitaires",
    deux_roues: "Négoce deux-roues",
    preparation: "Préparation & atelier VO",
    gestion_parc: "Gestion de parc & mandats",
    garage_meca: "Garage mécanique",
    garage_carrosserie: "Garage carrosserie",
    garage_mixte: "Garage mécanique & carrosserie",
  };
  const rename: Record<string, string> = {};
  if (!all && keys.every((k) => k === "deux_roues"))
    rename["/livre-police"] = "Livre de police & stock deux-roues";
  const open = new Set(all ? ACTIVITY_TABS : keys.flatMap((k) => TABS_BY_TRADE[k] ?? []));
  return {
    label: all
      ? "Négoce automobile & VO"
      : keys.length === 1
        ? (LABELS[keys[0]!] ?? "Négoce automobile & VO")
        : keys.every((k) => k.startsWith("garage_"))
          ? "Garage mécanique & carrosserie"
          : "Automobile multi-activités",
    hidden: ACTIVITY_TABS.filter((t) => !open.has(t)),
    rename,
  };
}

/* ---------- Démarches SIV : fiche prête à transmettre ---------- */

/** Portail des professionnels habilités (ANTS, immatriculation). */
export const ANTS_PRO_URL = "https://immatriculation.ants.gouv.fr/";

export type SivSheet = {
  /** Démarche et échéance. */
  demarche: string;
  echeance: string | null;
  /** Lignes à recopier sur le portail ou à envoyer au prestataire. */
  rows: [string, string][];
  /** Champs manquants qui bloqueront la démarche. */
  missing: string[];
  /** Données structurées, prêtes pour l'interface d'un prestataire SIV partenaire. */
  payload: Record<string, string | number | null>;
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const frDate = (v: unknown) =>
  s(v)
    ? new Date(`${s(v).slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })
    : "";

/** Rassemble ce qu'il faut pour une démarche SIV (DA, cession, changement de titulaire…) depuis le livre de police et le fichier des tiers. */
export function sivSheet(
  d: AutoRow,
  vehicle: AutoRow | undefined,
  parties: AutoRow[],
  tradeName = "",
): SivSheet {
  const kind = s(d.kind);
  const party = (id: unknown) => parties.find((p) => p.id === id);
  const seller = party(vehicle?.supplier_id);
  const buyer = party(vehicle?.buyer_id);
  const isPurchase = /achat/i.test(kind);
  const needsBuyer = /titulaire|cession/i.test(kind);
  const rows: [string, string][] = [
    ["Démarche", kind],
    ["Immatriculation", s(vehicle?.plate)],
    ["Numéro VIN (case E)", s(vehicle?.vin)],
    [
      "Marque / modèle",
      [vehicle?.make, vehicle?.model, vehicle?.version].map(s).filter(Boolean).join(" "),
    ],
    ["1re mise en circulation", frDate(vehicle?.first_registration)],
    [
      "Kilométrage",
      vehicle?.mileage ? `${Number(vehicle.mileage).toLocaleString("fr-FR")} km` : "",
    ],
    ["N° de police", s(vehicle?.ref)],
  ];
  if (isPurchase) {
    rows.push(["Date d'achat", frDate(vehicle?.entry_date)]);
    rows.push(["Vendeur (ancien titulaire)", s(seller?.name) || s(vehicle?.supplier_identity)]);
    rows.push(["Justificatif du vendeur", s(seller?.id_document)]);
    rows.push([
      "Adresse du vendeur",
      [seller?.address, seller?.city].map(s).filter(Boolean).join(", "),
    ]);
    rows.push(["Acquéreur professionnel", tradeName]);
  }
  if (needsBuyer) {
    rows.push(["Date de vente", frDate(vehicle?.sale_date)]);
    rows.push(["Nouveau titulaire", s(buyer?.name) || s(vehicle?.buyer_identity)]);
    rows.push(["Justificatif du nouveau titulaire", s(buyer?.id_document)]);
    rows.push([
      "Adresse du nouveau titulaire",
      [buyer?.address, buyer?.city].map(s).filter(Boolean).join(", "),
    ]);
  }
  const required = [
    "Immatriculation",
    "Numéro VIN (case E)",
    "Marque / modèle",
    ...(isPurchase ? ["Date d'achat", "Vendeur (ancien titulaire)"] : []),
    ...(needsBuyer ? ["Date de vente", "Nouveau titulaire"] : []),
  ];
  const missing = required.filter((k) => !rows.find(([l]) => l === k)?.[1]);
  return {
    demarche: kind,
    echeance: d.due_on ? s(d.due_on) : null,
    rows: rows.filter(([, v]) => v !== ""),
    missing,
    payload: {
      demarche: kind,
      immatriculation: s(vehicle?.plate) || null,
      vin: s(vehicle?.vin) || null,
      marque: s(vehicle?.make) || null,
      modele: s(vehicle?.model) || null,
      date_premiere_immatriculation: s(vehicle?.first_registration) || null,
      kilometrage: vehicle?.mileage ? Number(vehicle.mileage) : null,
      date_operation: (isPurchase ? s(vehicle?.entry_date) : s(vehicle?.sale_date)) || null,
      vendeur: isPurchase
        ? s(seller?.name) || s(vehicle?.supplier_identity) || null
        : tradeName || null,
      acquereur: isPurchase
        ? tradeName || null
        : s(buyer?.name) || s(vehicle?.buyer_identity) || null,
      reference_interne: s(vehicle?.ref) || null,
    },
  };
}

/* ---------- Calculs des nouveaux onglets ---------- */

/** Commission d'un dépôt-vente ou honoraires d'un mandat : forfait, ou pourcentage d'une base. */
export const feeAmount = (mode: unknown, value: unknown, base: unknown) =>
  mode === "Pourcentage" ? Math.round((n(value) / 100) * n(base) * 100) / 100 : n(value);

/** Prix de vente minimum d'un dépôt-vente : net déposant + commission + frais (la commission en % porte sur le prix net). */
export const consignmentFloor = (r: AutoRow) =>
  n(r.net_price) + feeAmount(r.commission_mode, r.commission_value, r.net_price) + n(r.fees);

/** Véhicules en stock correspondant à un prospect (marque, modèle, énergie, boîte, budget, kilométrage, année). */
export function matchLead(lead: AutoRow, vehicles: AutoRow[]): AutoRow[] {
  const eq = (a: unknown, b: unknown) =>
    !a || String(a).toLowerCase() === String(b ?? "").toLowerCase();
  const has = (a: unknown, b: unknown) =>
    !a ||
    String(b ?? "")
      .toLowerCase()
      .includes(String(a).toLowerCase());
  return vehicles.filter(
    (v) =>
      inStock(v) &&
      v.status !== "Réservé (Acompte)" &&
      eq(lead.wanted_make, v.make) &&
      has(lead.wanted_model, v.model) &&
      eq(lead.energy, v.energy) &&
      eq(lead.gearbox, v.gearbox) &&
      (!lead.budget_max ||
        (v.asking_price !== null &&
          v.asking_price !== undefined &&
          n(v.asking_price) <= n(lead.budget_max))) &&
      (!lead.max_mileage ||
        (v.mileage !== null && v.mileage !== undefined && n(v.mileage) <= n(lead.max_mileage))) &&
      (!lead.min_year ||
        (v.first_registration
          ? Number(String(v.first_registration).slice(0, 4)) >= n(lead.min_year)
          : false)),
  );
}

/** Échéances de gestion de parc dans les N jours (entretien, contrôle technique, assurance, fin de contrat). */
export function fleetDue(r: AutoRow, days = 30, today = new Date()): string[] {
  const t = today.toISOString().slice(0, 10);
  const lim = new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);
  const out: string[] = [];
  for (const [k, label] of [
    ["next_service_on", "entretien"],
    ["next_ct_on", "contrôle technique"],
    ["insurance_ends_on", "assurance"],
    ["contract_ends_on", "fin de contrat"],
  ] as const) {
    const d = r[k] ? String(r[k]).slice(0, 10) : "";
    if (d && d <= lim) out.push(`${label}${d < t ? " (dépassé)" : ""}`);
  }
  return out;
}
