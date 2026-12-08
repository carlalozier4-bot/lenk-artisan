/**
 * LENK OS : description des modules métier (champs, listes, colonnes), calquée sur le classeur
 * « LENK OS comptabilité métier d'immobilier ». Fonctions pures, partagées entre le serveur et l'écran.
 */

import {
  APPLICANT_STATUSES,
  LEASE_STATUSES,
  PROPERTY_STATUSES,
  ZONES,
  rentalAlerts,
} from "./immo-rental";

export type ImmoTable =
  | "immo_mandates"
  | "immo_opportunities"
  | "immo_appointments"
  | "immo_partners"
  | "immo_diagnostics"
  | "immo_transactions"
  | "immo_hoguet_register"
  | "immo_negotiators"
  | "immo_fee_scale"
  | "immo_visit_slips"
  | "immo_trips"
  | "immo_properties"
  | "immo_leases"
  | "immo_rent_calls"
  | "immo_property_expenses"
  | "immo_owner_payouts"
  | "immo_applicants"
  | "immo_inspections";

export const IMMO_TABLES: readonly ImmoTable[] = [
  "immo_mandates",
  "immo_opportunities",
  "immo_appointments",
  "immo_partners",
  "immo_diagnostics",
  "immo_transactions",
  "immo_hoguet_register",
  "immo_negotiators",
  "immo_fee_scale",
  "immo_visit_slips",
  "immo_trips",
  "immo_properties",
  "immo_leases",
  "immo_rent_calls",
  "immo_property_expenses",
  "immo_owner_payouts",
  "immo_applicants",
  "immo_inspections",
];
export const isImmoTable = (v: unknown): v is ImmoTable =>
  typeof v === "string" && (IMMO_TABLES as readonly string[]).includes(v);

export type FieldKind =
  | "text"
  | "textarea"
  | "number"
  | "money"
  | "percent"
  | "date"
  | "datetime"
  | "select"
  | "ref"
  | "bool"
  | "employee";
export type Field = {
  key: string;
  label: string;
  kind: FieldKind;
  options?: readonly string[];
  /** Pour kind = "ref" : table liée et champ affiché. */
  ref?: { table: ImmoTable; label: string };
  required?: boolean;
  hint?: string;
  /** Champ modifiable uniquement à la création (registre Hoguet). */
  createOnly?: boolean;
  /** Case à cocher décochée par défaut sur une nouvelle ligne. */
  defaultOff?: boolean;
};
/** Colonnes lues dans les tables immo_* (y compris les colonnes calculées par la base). */
export type RowKey =
  | "client_email"
  | "confirm_token"
  | "confirmation_sent_at"
  | "reminder_sent_at"
  | "confirmed_at"
  | "ref"
  | "name"
  | "status"
  | "created_at"
  | "company_id"
  | "taken_on"
  | "mandate_type"
  | "property_type"
  | "city"
  | "address"
  | "surface"
  | "rooms"
  | "negotiator_id"
  | "seller_client_id"
  | "seller_name"
  | "net_price"
  | "fee_rate_ttc"
  | "fee_fixed_ttc"
  | "fee_ttc"
  | "price_fai"
  | "dpe_class"
  | "expires_on"
  | "highlights"
  | "entered_on"
  | "prospect_name"
  | "client_id"
  | "mandate_id"
  | "stage"
  | "probability"
  | "value_fai"
  | "estimated_fee"
  | "weighted_fee"
  | "source"
  | "last_contact"
  | "next_action"
  | "starts_at"
  | "kind"
  | "parties"
  | "phone"
  | "place"
  | "notes"
  | "category"
  | "company_name"
  | "contact_name"
  | "area"
  | "email"
  | "role"
  | "usual_delay"
  | "convention"
  | "diagnostician"
  | "done_on"
  | "consumption_kwh"
  | "energy_audit"
  | "asbestos_lead"
  | "elec_gas"
  | "termites_erp"
  | "carrez_surface"
  | "act_date"
  | "operation"
  | "property_label"
  | "buyer_name"
  | "amount"
  | "vat_rate"
  | "fee_ht"
  | "retrocession_rate"
  | "commission_ht"
  | "notary"
  | "invoice_id"
  | "order_no"
  | "registered_on"
  | "property_desc"
  | "owner_name"
  | "property_address"
  | "negotiator_label"
  | "funds_handling"
  | "outcome"
  | "outcome_on"
  | "annual_target"
  | "cci_attestation"
  | "active"
  | "min_price"
  | "max_price"
  | "rate_ttc"
  | "fixed_ttc"
  | "label"
  | "employee_id"
  | "cci_expires_on"
  | "training_period_end"
  | "training_hours_done"
  | "visited_at"
  | "visitor_name"
  | "visitor_phone"
  | "visitor_email"
  | "feedback_interest"
  | "feedback_positive"
  | "feedback_negative"
  | "feedback_price"
  | "trip_date"
  | "purpose"
  | "km"
  | "immo_negotiator_id"
  | "first_name"
  | "notes"
  | "furnished"
  | "zone"
  | "owner_email"
  | "owner_iban_note"
  | "management_fee_rate"
  | "tenant_name"
  | "tenant_email"
  | "water_cold"
  | "water_hot"
  | "elec_index"
  | "elec_hc_index"
  | "gas_index"
  | "heating"
  | "keys_detail"
  | "smoke_detector"
  | "general_state"
  | "tenant_phone"
  | "start_on"
  | "end_on"
  | "rent_hc"
  | "charges"
  | "recharges"
  | "auto_reminders"
  | "comment"
  | "billed_call_id"
  | "deposit"
  | "payment_day"
  | "irl_quarter"
  | "irl_value"
  | "next_revision_on"
  | "notice_given_on"
  | "insurance_until"
  | "exit_on"
  | "deposit_returned_on"
  | "deposit_returned"
  | "deposit_retained"
  | "deposit_retained_reason"
  | "property_id"
  | "lease_id"
  | "period"
  | "amount_due"
  | "amount_paid"
  | "paid_on"
  | "last_reminder_on"
  | "spent_on"
  | "supplier"
  | "recoverable"
  | "rents_collected"
  | "fees_ttc"
  | "expenses"
  | "net_amount"
  | "monthly_income"
  | "guarantor"
  | "occupants"
  | "keys_count"
  | "meters"
  | "remarks"
  | "conforming"
  | "tenant_signature_png"
  | "signed_on"
  | "signed_method"
  | "signed_to"
  | "owner_name";
export type Cell = string | number | boolean | null;
export type Row = { id: string } & Partial<Record<RowKey, Cell>>;
export type Values = Partial<Record<RowKey, Cell>>;
/** Lecture d'une colonne par son nom (champ de formulaire dynamique). */
export const cell = (r: Row | null | undefined, key: string): Cell | undefined =>
  r ? (r as Record<string, Cell>)[key] : undefined;

// ——— Listes issues de l'onglet Paramètres du classeur ———
export const MANDATE_TYPES = [
  "Mandat Exclusif",
  "Mandat Simple",
  "Mandat Semi-Exclusif",
  "Mandat de Vente Co-délégué",
  "Mandat de Recherche Acquéreur",
  "Mandat de Location Simple",
  "Mandat de Location Exclusif",
  "Mandat de Gestion Locative",
] as const;
export const MANDATE_STATUSES = [
  "1. En prospection",
  "2. Mandat Actif / En Vente",
  "3. Offre d'achat en cours",
  "4. Compromis signé",
  "5. Acte Authentique Signé",
  "6. Facturé & Encaissé",
  "7. Offre Refusée / Expiré",
  "8. Vente Annulée / Rétracté",
  "9. Mandat Sans Suite / Archivé",
] as const;
/** Statuts qui comptent dans le portefeuille actif (valeur FAI en stock). */
export const ACTIVE_MANDATE_STATUSES: readonly string[] = MANDATE_STATUSES.slice(0, 4);
export const PROPERTY_TYPES = [
  "Appartement T1/T2",
  "Appartement T3/T4+",
  "Maison Individuelle / Villa",
  "Propriété de Caractère",
  "Immeuble de Rapport",
  "Local Commercial / Boutique",
  "Bureaux / Tertiaire",
  "Terrain à Bâtir",
  "Parking / Garage / Box",
  "Loft / Atelier d'Artiste",
  "Viager (Libre / Occupé)",
  "Propriété Équestre / Forêt",
  "Château / Domaine viticole",
  "Fonds de Commerce / Droit au Bail",
] as const;
export const DPE_CLASSES = ["", "A", "B", "C", "D", "E", "F", "G", "Non soumis"] as const;
export const PIPELINE_STAGES = [
  "1. Prospection & Estimation",
  "2. Visite & Découverte Client",
  "3. Négociation & Offre d'Achat",
  "4. Clôture (Compromis & Acte)",
  "5. SAV & Fidélisation Client",
] as const;
/** Probabilité par défaut selon l'étape du pipeline (modifiable sur chaque affaire). */
export const STAGE_PROBABILITY: Record<number, number> = { 1: 0.2, 2: 0.4, 3: 0.7, 4: 0.9, 5: 1 };
export const LEAD_SOURCES = [
  "SeLoger / Logic-Immo",
  "LeBonCoin Immo",
  "Bien'Ici / Figaro Immo",
  "Vitrine Agence & Passage",
  "Réseau & Bouche-à-oreille",
  "Pige Téléphonique / Cadastre",
  "Partenaires Notaires & Banques",
  "Réseaux Sociaux (Instagram/LinkedIn)",
  "Campagne Emailing & Flyer",
  "Base Données Acquéreurs Agence",
  "Événements & Salons Immo",
  "Site Internet Agence",
  "Apporteurs d'Affaires",
  "Anciens Clients Vendeurs",
] as const;
export const OPPORTUNITY_STATUSES = ["En cours", "Gagné / Conclu", "Perdu", "Abandonné"] as const;
export const APPOINTMENT_KINDS = [
  "Visite Découverte Acquéreur",
  "Contre-visite Acquéreur avec Expert",
  "Prise de Mandat & Estimation Biens",
  "Négociation & Offre d'Achat",
  "Signature Compromis de Vente",
  "Signature Acte Authentique (Clôture)",
  "Réunion Technique Diagnostics & DDT",
  "Remise des Clés & Clôture SAV",
] as const;
export const APPOINTMENT_STATUSES = [
  "À confirmer",
  "Confirmé",
  "Réalisé",
  "Annulé",
  "Reporté",
] as const;
export const PARTNER_CATEGORIES = [
  "Étude Notariale",
  "Diagnostiqueur DDT",
  "Bureau d'Études Énergie",
  "Courtier en Financement",
  "Partenaire Bancaire",
  "Géomètre-Expert",
  "Média & Visite Virtuelle",
  "Artisan / Entreprise Travaux",
  "Avocat / Juriste",
] as const;
export const PARTNER_STATUSES = ["Partenaire Agréé", "Référencé", "En test", "Inactif"] as const;
export const DDT_STATUSES = [
  "À compléter",
  "DDT Complet & Conforme",
  "Anomalie à traiter",
  "Diagnostic expiré",
] as const;
export const TRANSACTION_OPERATIONS = [
  "Vente Immobilière",
  "Location Résidentielle",
  "Location Commerciale",
  "Cession Fonds de Commerce",
] as const;
export const TRANSACTION_STATUSES = [
  "Compromis signé",
  "En attente virement notarié",
  "Encaissé Notaire",
  "Facturé",
  "Annulée",
] as const;
export const NEGOTIATOR_ROLES = [
  "Directrice / Directeur d'Agence",
  "Conseiller Vente Senior (Salarié)",
  "Négociateur Vente Confirmé",
  "Agent Commercial Indépendant (RSAC)",
  "Conseiller Location & Transaction",
  "Négociateur Junior (Alternant)",
] as const;
export const FUNDS_HANDLING = [
  "Sans maniement de fonds (Séquestre notaire)",
  "Avec maniement de fonds (Compte séquestre agence)",
] as const;

// ——— Champs de chaque module ———
const neg = { table: "immo_negotiators", label: "name" } as const;
const mandate = { table: "immo_mandates", label: "ref" } as const;
const property = { table: "immo_properties", label: "address" } as const;
const lease = { table: "immo_leases", label: "tenant_name" } as const;

export const FIELDS: Record<ImmoTable, Field[]> = {
  immo_mandates: [
    {
      key: "ref",
      label: "N° de mandat",
      kind: "text",
      hint: "Laissé vide : numéro automatique (MND-AAAA-NNN).",
    },
    { key: "taken_on", label: "Date de prise", kind: "date", required: true },
    {
      key: "mandate_type",
      label: "Type de mandat",
      kind: "select",
      options: MANDATE_TYPES,
      required: true,
    },
    { key: "property_type", label: "Type de bien", kind: "select", options: PROPERTY_TYPES },
    { key: "city", label: "Ville / emplacement", kind: "text" },
    { key: "address", label: "Adresse du bien", kind: "text" },
    { key: "surface", label: "Surface (m²)", kind: "number" },
    { key: "rooms", label: "Pièces", kind: "number" },
    { key: "negotiator_id", label: "Négociateur référent", kind: "ref", ref: neg },
    { key: "seller_name", label: "Vendeur / mandant", kind: "text", required: true },
    { key: "net_price", label: "Prix net vendeur (€)", kind: "money", required: true },
    {
      key: "fee_rate_ttc",
      label: "Taux d'honoraires TTC (%)",
      kind: "percent",
      hint: "Laissé vide : calculé avec votre barème.",
    },
    { key: "fee_fixed_ttc", label: "Ou forfait d'honoraires TTC (€)", kind: "money" },
    { key: "dpe_class", label: "DPE", kind: "select", options: DPE_CLASSES },
    { key: "status", label: "Statut du mandat", kind: "select", options: MANDATE_STATUSES },
    {
      key: "expires_on",
      label: "Échéance du mandat",
      kind: "date",
      hint: "Laissée vide : 3 mois après la prise.",
    },
    { key: "highlights", label: "Points clés & atouts", kind: "textarea" },
  ],
  immo_opportunities: [
    {
      key: "ref",
      label: "ID opportunité",
      kind: "text",
      hint: "Laissé vide : numéro automatique.",
    },
    { key: "entered_on", label: "Date d'entrée", kind: "date" },
    { key: "prospect_name", label: "Acquéreur / prospect", kind: "text", required: true },
    { key: "mandate_id", label: "Bien ciblé (mandat)", kind: "ref", ref: mandate },
    { key: "negotiator_id", label: "Négociateur référent", kind: "ref", ref: neg },
    {
      key: "stage",
      label: "Étape du pipeline",
      kind: "select",
      options: PIPELINE_STAGES,
      required: true,
    },
    {
      key: "probability",
      label: "Probabilité (%)",
      kind: "percent",
      hint: "Laissée vide : selon l'étape (20 → 100 %).",
    },
    { key: "value_fai", label: "Valeur FAI (€)", kind: "money" },
    { key: "estimated_fee", label: "Honoraires estimés (€)", kind: "money" },
    { key: "source", label: "Source du lead", kind: "select", options: LEAD_SOURCES },
    { key: "last_contact", label: "Dernier contact", kind: "date" },
    { key: "next_action", label: "Prochaine action commerciale", kind: "text" },
    { key: "status", label: "Statut", kind: "select", options: OPPORTUNITY_STATUSES },
  ],
  immo_appointments: [
    {
      key: "ref",
      label: "Réf. événement",
      kind: "text",
      hint: "Laissée vide : numéro automatique.",
    },
    { key: "starts_at", label: "Date & heure", kind: "datetime", required: true },
    {
      key: "kind",
      label: "Type de rendez-vous",
      kind: "select",
      options: APPOINTMENT_KINDS,
      required: true,
    },
    { key: "mandate_id", label: "Affaire / mandat", kind: "ref", ref: mandate },
    { key: "negotiator_id", label: "Négociateur référent", kind: "ref", ref: neg },
    { key: "parties", label: "Contact / parties prenantes", kind: "text" },
    { key: "phone", label: "Téléphone", kind: "text" },
    {
      key: "client_email",
      label: "E-mail du client (confirmation automatique)",
      kind: "text",
      hint: "S'il est rempli, le client reçoit un e-mail à la création du rendez-vous, puis un rappel la veille avec un bouton pour confirmer.",
    },
    { key: "place", label: "Lieu / office notarial", kind: "text" },
    { key: "status", label: "Statut", kind: "select", options: APPOINTMENT_STATUSES },
    { key: "notes", label: "Notes & modalités", kind: "textarea" },
  ],
  immo_partners: [
    {
      key: "ref",
      label: "Réf. partenaire",
      kind: "text",
      hint: "Laissée vide : numéro automatique.",
    },
    {
      key: "category",
      label: "Catégorie",
      kind: "select",
      options: PARTNER_CATEGORIES,
      required: true,
    },
    { key: "company_name", label: "Raison sociale / cabinet", kind: "text", required: true },
    { key: "contact_name", label: "Interlocuteur", kind: "text" },
    { key: "area", label: "Ville & secteur", kind: "text" },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "email", label: "Email", kind: "text" },
    { key: "role", label: "Rôle dans la vente", kind: "textarea" },
    { key: "usual_delay", label: "Délai moyen d'intervention", kind: "text" },
    { key: "convention", label: "Convention / avantage client", kind: "text" },
    { key: "status", label: "Statut", kind: "select", options: PARTNER_STATUSES },
  ],
  immo_diagnostics: [
    {
      key: "ref",
      label: "Réf. dossier DDT",
      kind: "text",
      hint: "Laissée vide : numéro automatique.",
    },
    { key: "mandate_id", label: "Mandat", kind: "ref", ref: mandate, required: true },
    { key: "diagnostician", label: "Diagnostiqueur", kind: "text" },
    { key: "done_on", label: "Date des diagnostics", kind: "date" },
    { key: "dpe_class", label: "Classe DPE", kind: "select", options: DPE_CLASSES },
    { key: "consumption_kwh", label: "Consommation (kWh/m²/an)", kind: "number" },
    {
      key: "energy_audit",
      label: "Audit énergétique (loi Climat)",
      kind: "text",
      hint: "Obligatoire pour la vente d'une maison ou d'un immeuble classé E, F ou G.",
    },
    { key: "asbestos_lead", label: "Amiante & plomb (CREP)", kind: "text" },
    { key: "elec_gas", label: "Électricité & gaz (3 ans)", kind: "text" },
    { key: "termites_erp", label: "Termites & ERP (6 mois)", kind: "text" },
    { key: "carrez_surface", label: "Surface Carrez (m²)", kind: "number" },
    { key: "status", label: "Statut du DDT", kind: "select", options: DDT_STATUSES },
  ],
  immo_transactions: [
    {
      key: "ref",
      label: "N° facture / appel",
      kind: "text",
      hint: "Laissé vide : numéro automatique.",
    },
    { key: "act_date", label: "Date de l'acte", kind: "date", required: true },
    { key: "mandate_id", label: "Mandat", kind: "ref", ref: mandate },
    {
      key: "operation",
      label: "Type d'opération",
      kind: "select",
      options: TRANSACTION_OPERATIONS,
      required: true,
    },
    { key: "property_label", label: "Désignation du bien", kind: "text" },
    { key: "buyer_name", label: "Acquéreur / preneur", kind: "text", required: true },
    { key: "seller_name", label: "Vendeur / mandant", kind: "text", required: true },
    {
      key: "amount",
      label: "Montant transaction / loyer annuel (€)",
      kind: "money",
      required: true,
    },
    { key: "fee_rate_ttc", label: "Taux d'honoraires TTC (%)", kind: "percent", required: true },
    { key: "vat_rate", label: "Taux de TVA (%)", kind: "percent", hint: "20 % par défaut." },
    { key: "negotiator_id", label: "Négociateur référent", kind: "ref", ref: neg },
    {
      key: "retrocession_rate",
      label: "Taux de rétrocession (%)",
      kind: "percent",
      hint: "Laissé vide : taux de la fiche du négociateur.",
    },
    { key: "notary", label: "Étude notariale", kind: "text" },
    { key: "status", label: "Statut", kind: "select", options: TRANSACTION_STATUSES },
  ],
  immo_hoguet_register: [
    { key: "registered_on", label: "Date d'inscription", kind: "date", createOnly: true },
    {
      key: "mandate_type",
      label: "Type de mandat",
      kind: "select",
      options: MANDATE_TYPES,
      required: true,
      createOnly: true,
    },
    {
      key: "property_desc",
      label: "Nature & désignation du bien",
      kind: "text",
      required: true,
      createOnly: true,
    },
    {
      key: "owner_name",
      label: "Mandant / propriétaire",
      kind: "text",
      required: true,
      createOnly: true,
    },
    { key: "property_address", label: "Adresse / emplacement", kind: "text", createOnly: true },
    { key: "net_price", label: "Prix net vendeur (€)", kind: "money", createOnly: true },
    { key: "fee_ttc", label: "Honoraires TTC (€)", kind: "money", createOnly: true },
    {
      key: "negotiator_label",
      label: "Négociateur titulaire de l'attestation",
      kind: "text",
      createOnly: true,
    },
    {
      key: "funds_handling",
      label: "Maniement de fonds",
      kind: "select",
      options: FUNDS_HANDLING,
      createOnly: true,
    },
    { key: "expires_on", label: "Échéance du mandat", kind: "date", createOnly: true },
    {
      key: "outcome",
      label: "Suite donnée",
      kind: "text",
      hint: "Ne peut être inscrite qu'une seule fois.",
    },
    { key: "outcome_on", label: "Date de la suite donnée", kind: "date" },
  ],
  immo_negotiators: [
    { key: "name", label: "Nom", kind: "text", required: true },
    { key: "role", label: "Rôle & statut", kind: "select", options: NEGOTIATOR_ROLES },
    {
      key: "retrocession_rate",
      label: "Commission / rétrocession signée au contrat (%)",
      kind: "percent",
      required: true,
      hint: "Part des honoraires HT : prime du salarié (versée avec la paie) ou rétrocession de l'indépendant (payée sur facture).",
    },
    { key: "annual_target", label: "Objectif de CA annuel (€)", kind: "money" },
    { key: "cci_attestation", label: "Carte T / attestation CCI", kind: "text" },
    { key: "cci_expires_on", label: "Validité de l'attestation", kind: "date" },
    { key: "training_period_end", label: "Fin de la période de formation (3 ans)", kind: "date" },
    {
      key: "training_hours_done",
      label: "Heures de formation faites",
      kind: "number",
      hint: "42 h sur 3 ans, dont déontologie et non-discrimination.",
    },
    {
      key: "employee_id",
      label: "Compte collaborateur (fiche salarié)",
      kind: "employee",
      hint: "Relie le négociateur à son espace : invitez-le d'abord dans Équipe & accès.",
    },
    { key: "active", label: "Actif", kind: "bool" },
  ],
  // Saisis par les négociateurs dans leur espace : consultation seule côté agence.
  immo_visit_slips: [],
  immo_trips: [],
  // Location et gestion locative.
  immo_properties: [
    {
      key: "ref",
      label: "N° de bien",
      kind: "text",
      hint: "Laissé vide : numéro automatique (BIEN-AAAA-NNN).",
    },
    { key: "address", label: "Adresse du logement", kind: "text", required: true },
    { key: "city", label: "Ville", kind: "text" },
    {
      key: "property_type",
      label: "Type de bien",
      kind: "select",
      options: PROPERTY_TYPES,
      required: true,
    },
    {
      key: "surface",
      label: "Surface habitable (m²)",
      kind: "number",
      hint: "Sert au plafond des honoraires du locataire.",
    },
    { key: "rooms", label: "Pièces", kind: "number" },
    { key: "furnished", label: "Logement meublé", kind: "bool", defaultOff: true },
    {
      key: "zone",
      label: "Zone",
      kind: "select",
      options: ZONES,
      required: true,
      hint: "Zone très tendue : Paris et communes limitrophes ; zone tendue : agglomérations soumises à la taxe sur les logements vacants.",
    },
    { key: "owner_name", label: "Propriétaire (bailleur)", kind: "text", required: true },
    { key: "owner_email", label: "E-mail du propriétaire", kind: "text" },
    {
      key: "owner_iban_note",
      label: "Coordonnées de reversement",
      kind: "text",
      hint: "Rappel interne (ne saisissez pas l'IBAN complet ici).",
    },
    { key: "negotiator_id", label: "Gestionnaire référent", kind: "ref", ref: neg },
    {
      key: "management_fee_rate",
      label: "Honoraires de gestion TTC (% des sommes encaissées)",
      kind: "percent",
      hint: "Valeur par défaut : 7 %. À régler bien par bien selon le mandat de gestion signé avec le propriétaire.",
    },
    { key: "dpe_class", label: "Classe DPE", kind: "select", options: DPE_CLASSES },
    { key: "status", label: "Statut", kind: "select", options: PROPERTY_STATUSES, required: true },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  immo_leases: [
    {
      key: "ref",
      label: "N° de bail",
      kind: "text",
      hint: "Laissé vide : numéro automatique (BAIL-AAAA-NNN).",
    },
    { key: "property_id", label: "Bien loué", kind: "ref", ref: property, required: true },
    { key: "tenant_name", label: "Locataire", kind: "text", required: true },
    { key: "tenant_email", label: "E-mail du locataire", kind: "text" },
    { key: "tenant_phone", label: "Téléphone du locataire", kind: "text" },
    { key: "start_on", label: "Début du bail", kind: "date", required: true },
    {
      key: "end_on",
      label: "Fin du bail",
      kind: "date",
      hint: "3 ans (vide), 1 an (meublé), 9 mois (étudiant).",
    },
    { key: "rent_hc", label: "Loyer hors charges (€)", kind: "money", required: true },
    { key: "charges", label: "Provision sur charges (€)", kind: "money" },
    {
      key: "deposit",
      label: "Dépôt de garantie (€)",
      kind: "money",
      hint: "Maximum : 1 mois de loyer hors charges (vide), 2 mois (meublé).",
    },
    {
      key: "payment_day",
      label: "Jour de paiement du loyer",
      kind: "number",
      hint: "Entre 1 et 28. 5 par défaut.",
    },
    {
      key: "irl_quarter",
      label: "Trimestre de référence IRL",
      kind: "text",
      hint: "Ex. T2 2026, indiqué dans le bail.",
    },
    { key: "irl_value", label: "Valeur de l'IRL de référence", kind: "number" },
    {
      key: "next_revision_on",
      label: "Prochaine révision du loyer",
      kind: "date",
      hint: "Laissé vide : un an après le début du bail.",
    },
    {
      key: "auto_reminders",
      label: "Relances automatiques des impayés par e-mail",
      kind: "bool",
      hint: "Rappel aimable 5 jours après l'échéance, au plus tous les 10 jours. Décochez pour relancer vous-même.",
    },
    {
      key: "insurance_until",
      label: "Assurance habitation valable jusqu'au",
      kind: "date",
      hint: "Date de fin de l'attestation du locataire : une alerte vous prévient 60 jours avant.",
    },
    { key: "status", label: "Statut", kind: "select", options: LEASE_STATUSES, required: true },
    {
      key: "notice_given_on",
      label: "Congé reçu le",
      kind: "date",
      hint: "Préavis : 3 mois (1 mois en zone tendue ou meublé).",
    },
    { key: "exit_on", label: "Date de sortie", kind: "date" },
  ],
  // Générés par « Générer les loyers du mois » et mis à jour par « Encaisser » : consultation seule.
  immo_rent_calls: [],
  immo_owner_payouts: [],
  immo_property_expenses: [
    { key: "property_id", label: "Bien", kind: "ref", ref: property, required: true },
    { key: "spent_on", label: "Date", kind: "date", required: true },
    {
      key: "label",
      label: "Nature de la dépense",
      kind: "text",
      required: true,
      hint: "Ex. Réparation chaudière, taxe foncière, assurance PNO.",
    },
    { key: "supplier", label: "Fournisseur", kind: "text" },
    { key: "amount", label: "Montant TTC (€)", kind: "money", required: true },
    { key: "recoverable", label: "Récupérable sur le locataire", kind: "bool", defaultOff: true },
  ],
  immo_applicants: [
    {
      key: "ref",
      label: "N° de dossier",
      kind: "text",
      hint: "Laissé vide : numéro automatique (CAND-AAAA-NNN).",
    },
    { key: "name", label: "Candidat locataire", kind: "text", required: true },
    { key: "property_id", label: "Bien visé", kind: "ref", ref: property },
    { key: "email", label: "E-mail", kind: "text" },
    { key: "phone", label: "Téléphone", kind: "text" },
    { key: "monthly_income", label: "Revenus mensuels nets (€)", kind: "money" },
    { key: "occupants", label: "Nombre d'occupants", kind: "number" },
    {
      key: "guarantor",
      label: "Garant",
      kind: "text",
      hint: "Personne physique, société de caution ou garantie Visale.",
    },
    {
      key: "status",
      label: "Étape du dossier",
      kind: "select",
      options: APPLICANT_STATUSES,
      required: true,
    },
    { key: "notes", label: "Notes", kind: "textarea" },
  ],
  immo_inspections: [
    { key: "lease_id", label: "Bail", kind: "ref", ref: lease, required: true },
    { key: "kind", label: "Type", kind: "select", options: ["Entrée", "Sortie"], required: true },
    { key: "done_on", label: "Date de l'état des lieux", kind: "date", required: true },
    {
      key: "general_state",
      label: "État général du logement",
      kind: "select",
      options: ["Neuf", "Très bon état", "Bon état", "État d'usage", "État moyen", "Mauvais état"],
    },
    { key: "keys_count", label: "Clés remises (nombre)", kind: "number" },
    {
      key: "keys_detail",
      label: "Détail des clés et accès",
      kind: "text",
      hint: "Porte, boîte aux lettres, cave, parking, badge, télécommande, digicode.",
    },
    { key: "water_cold", label: "Compteur eau froide (index)", kind: "text" },
    { key: "water_hot", label: "Compteur eau chaude (index)", kind: "text" },
    { key: "elec_index", label: "Électricité : index base / heures pleines", kind: "text" },
    { key: "elec_hc_index", label: "Électricité : index heures creuses", kind: "text" },
    { key: "gas_index", label: "Compteur gaz (index)", kind: "text" },
    {
      key: "heating",
      label: "Chauffage et eau chaude",
      kind: "text",
      hint: "Type, état, dernier entretien de la chaudière, relevé du compteur collectif.",
    },
    { key: "smoke_detector", label: "Détecteur de fumée présent et testé", kind: "bool", defaultOff: true },
    {
      key: "meters",
      label: "Autres relevés (compteurs divisionnaires, cave…)",
      kind: "textarea",
    },
    {
      key: "remarks",
      label: "Observations générales",
      kind: "textarea",
      hint: "Le détail pièce par pièce, photos comprises, se fait ensuite avec « Relevé pièce par pièce ».",
    },
    {
      key: "conforming",
      label: "Conforme (sortie : aucune dégradation)",
      kind: "bool",
      hint: "Décoché : le dépôt peut être restitué sous 2 mois au lieu d'1.",
    },
  ],
  immo_fee_scale: [
    {
      key: "operation",
      label: "Opération",
      kind: "select",
      options: ["vente", "location"],
      required: true,
    },
    { key: "min_price", label: "À partir de (€)", kind: "money", required: true },
    {
      key: "max_price",
      label: "Jusqu'à (€, exclu)",
      kind: "money",
      hint: "Laissé vide : sans plafond.",
    },
    { key: "rate_ttc", label: "Taux TTC (%)", kind: "percent" },
    { key: "fixed_ttc", label: "Ou forfait TTC (€)", kind: "money" },
    { key: "label", label: "Libellé affiché", kind: "text" },
  ],
};

export const REF_PREFIX: Partial<Record<ImmoTable, string>> = {
  immo_mandates: "MND",
  immo_opportunities: "DEAL",
  immo_appointments: "RDV",
  immo_partners: "PAR",
  immo_diagnostics: "DDT",
  immo_transactions: "HON",
  immo_properties: "BIEN",
  immo_leases: "BAIL",
  immo_applicants: "CAND",
};

/** Prochain numéro de la forme PREFIX-AAAA-NNN, à partir des numéros existants. */
export function nextRef(
  prefix: string,
  existing: readonly string[],
  year = new Date().getFullYear(),
): string {
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  const max = existing.reduce((m, r) => {
    const x = re.exec(r);
    return x ? Math.max(m, Number(x[1])) : m;
  }, 0);
  return `${prefix}-${year}-${String(max + 1).padStart(3, "0")}`;
}

export type FeeTier = {
  operation: string;
  min_price: number;
  max_price: number | null;
  rate_ttc: number | null;
  fixed_ttc: number | null;
};
/** Tranche du barème qui s'applique à un prix (borne basse incluse, borne haute exclue). */
export function feeFromScale(
  scale: readonly FeeTier[],
  price: number,
  operation = "vente",
): { rate_ttc: number | null; fixed_ttc: number | null } | null {
  const tier = scale
    .filter(
      (t) =>
        t.operation === operation &&
        price >= Number(t.min_price) &&
        (t.max_price === null || price < Number(t.max_price)),
    )
    .sort((a, b) => Number(b.min_price) - Number(a.min_price))[0];
  return tier
    ? {
        rate_ttc: tier.rate_ttc === null ? null : Number(tier.rate_ttc),
        fixed_ttc: tier.fixed_ttc === null ? null : Number(tier.fixed_ttc),
      }
    : null;
}

/** Montants d'une transaction, identiques aux colonnes calculées de la base (barème exprimé TTC). */
export function transactionAmounts(
  amount: number,
  feeRateTtc: number,
  vatRate: number,
  retrocessionRate: number,
) {
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const feeTtc = r2(amount * feeRateTtc);
  const feeHt = r2(feeTtc / (1 + vatRate));
  const commissionHt = r2(feeHt * retrocessionRate);
  return {
    feeTtc,
    feeHt,
    vat: r2(feeTtc - feeHt),
    commissionHt,
    agencyNetHt: r2(feeHt - commissionHt),
  };
}

export function addMonths(isoDate: string, months: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

// ——— Alertes immobilières (tableau de bord de l'agence et espace négociateur) ———
export type ImmoAlert = {
  id: string;
  level: "danger" | "warning" | "info";
  title: string;
  detail: string;
  url:
    | "/mandats"
    | "/pipeline"
    | "/diagnostics"
    | "/transactions"
    | "/negociateurs"
    | "/loyers"
    | "/baux"
    | "/etats-des-lieux";
};
const DAY = 86_400_000;
const daysBetween = (from: string, to: Date) =>
  Math.round(
    (new Date(`${from.slice(0, 10)}T00:00:00Z`).getTime() -
      Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate())) /
      DAY,
  );
const fr = (d: unknown) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "";

/** Alertes à traiter : mandats à échéance, acquéreurs à relancer, diagnostics, actes à suivre, cartes T. Fonction pure. */
export function immoAlerts(
  d: {
    mandates?: Row[];
    opportunities?: Row[];
    diagnostics?: Row[];
    transactions?: Row[];
    negotiators?: Row[];
    properties?: Row[];
    leases?: Row[];
    rentCalls?: Row[];
    inspections?: Row[];
  },
  today = new Date(),
): ImmoAlert[] {
  const out: ImmoAlert[] = [];
  const active = (d.mandates ?? []).filter((m) =>
    ACTIVE_MANDATE_STATUSES.includes(String(m.status)),
  );
  for (const m of active) {
    if (!m.expires_on) continue;
    const left = daysBetween(String(m.expires_on), today);
    if (left < 0)
      out.push({
        id: `m-${m.id}`,
        level: "danger",
        title: `Mandat ${m.ref} échu`,
        detail: `Échu depuis le ${fr(m.expires_on)} : à renouveler par avenant ou à clôturer.`,
        url: "/mandats",
      });
    else if (left <= 15)
      out.push({
        id: `m-${m.id}`,
        level: "warning",
        title: `Mandat ${m.ref} : échéance dans ${left} j`,
        detail: `Échéance le ${fr(m.expires_on)} (${m.seller_name || "vendeur"}).`,
        url: "/mandats",
      });
  }
  for (const o of d.opportunities ?? []) {
    if (o.status !== "En cours") continue;
    const last = String(o.last_contact || o.entered_on || "");
    if (!last) continue;
    const since = -daysBetween(last, today);
    if (since >= 7)
      out.push({
        id: `o-${o.id}`,
        level: since >= 21 ? "danger" : "warning",
        title: `Relancer ${o.prospect_name}`,
        detail: `Dernier contact il y a ${since} jours${o.next_action ? ` · ${o.next_action}` : ""}.`,
        url: "/pipeline",
      });
    if (Number(o.stage) === 4 && -daysBetween(String(o.entered_on || last), today) > 90)
      out.push({
        id: `o4-${o.id}`,
        level: "warning",
        title: `Clôture longue : ${o.prospect_name}`,
        detail:
          "Affaire en clôture depuis plus de 3 mois : vérifier la date de l'acte et les conditions suspensives.",
        url: "/pipeline",
      });
  }
  const activeIds = new Set(active.map((m) => m.id));
  for (const g of d.diagnostics ?? []) {
    if (g.mandate_id && !activeIds.has(String(g.mandate_id))) continue;
    if (g.status === "Diagnostic expiré")
      out.push({
        id: `g-${g.id}`,
        level: "danger",
        title: `Diagnostic expiré (${g.ref})`,
        detail: "À refaire avant toute promesse de vente.",
        url: "/diagnostics",
      });
    else if (g.status === "Anomalie à traiter" || g.status === "À compléter")
      out.push({
        id: `g-${g.id}`,
        level: "warning",
        title: `DDT ${String(g.status).toLowerCase()} (${g.ref})`,
        detail: String(g.energy_audit || "Compléter le dossier de diagnostic technique."),
        url: "/diagnostics",
      });
  }
  for (const t of d.transactions ?? []) {
    if (
      (t.status === "Compromis signé" || t.status === "En attente virement notarié") &&
      t.act_date &&
      daysBetween(String(t.act_date), today) < 0
    )
      out.push({
        id: `t-${t.id}`,
        level: "warning",
        title: `Honoraires à encaisser (${t.ref})`,
        detail: `Acte prévu le ${fr(t.act_date)} : vérifier la signature et le virement du notaire.`,
        url: "/transactions",
      });
  }
  for (const n of d.negotiators ?? []) {
    if (!n.cci_expires_on || n.active === false) continue;
    const left = daysBetween(String(n.cci_expires_on), today);
    if (left <= 60)
      out.push({
        id: `n-${n.id}`,
        level: left < 0 ? "danger" : "warning",
        title: `Attestation de ${n.name}`,
        detail:
          left < 0
            ? `Expirée depuis le ${fr(n.cci_expires_on)} : il ne peut plus négocier.`
            : `Expire le ${fr(n.cci_expires_on)} : prévoir le renouvellement.`,
        url: "/negociateurs",
      });
  }
  const rank = { danger: 0, warning: 1, info: 2 };
  out.push(...rentalAlerts(d, today));
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Ligne unique d'une facture d'honoraires créée depuis une transaction (montant HT, TVA ajoutée par la facture). */
export function feeInvoiceLine(t: Row & { mandate_ref?: Cell | undefined }) {
  const actDate = t.act_date
    ? new Date(`${String(t.act_date).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR")
    : "";
  const parts = [
    `Honoraires de ${String(t.operation ?? "transaction").toLowerCase()}`,
    t.property_label ? String(t.property_label) : "",
    t.mandate_ref ? `mandat n° ${t.mandate_ref}` : "",
    actDate ? `acte du ${actDate}` : "",
  ].filter(Boolean);
  return {
    name: parts.join(" — ").slice(0, 300),
    unit: "forfait",
    quantity: 1,
    unitPrice: Math.round(Number(t.fee_ht ?? 0) * 100) / 100,
    progress: 100,
    previousProgress: 0,
  };
}
