export const ENTREPRISE = { nom: "LENK Rénovation", ville: "Orléans (45)", siret: "912 345 678 00019", assureur: "SMABTP", tel: "33612345678" };

export type Chantier = { code: string; client: string; budget: number; facture: number; debourse: number; statut: "En cours" | "Réception" | "Démarrage" | "Terminé" };
export const CHANTIERS: Chantier[] = [
  { code: "CHT-2026-01", client: "SCI Immobilière Dupont", budget: 120000, facture: 48000, debourse: 15890.4, statut: "En cours" },
  { code: "CHT-2026-02", client: "Sophie Martin", budget: 38500, facture: 19250, debourse: 6120.3, statut: "En cours" },
  { code: "CHT-2026-03", client: "Mairie de Saint-Jean-de-Braye", budget: 87000, facture: 8700, debourse: 3157, statut: "Démarrage" },
];
export const DEBOURSE_COMPOSANTES = [
  { label: "Main d'œuvre propre", montant: 10830.0 },
  { label: "Matériaux", montant: 8962.7 },
  { label: "Sous-traitance", montant: 4200.0 },
  { label: "Engins & location", montant: 1175.0 },
];
export const DASH = { ca: 75950, debourse: 25167.7, marge: 54128.8, resteAVivre: 32662.69 };

export const CLIENTS = [
  { code: "CHT-2026-01", nom: "SCI Immobilière Dupont", type: "Pro", vip: true, contact: "M. Dupont · 06 12 45 78 90", ville: "Orléans", marche: 120000, facture: 48000, encaisse: 43000, statut: "En cours", decennale: "SMABTP n°45-889" },
  { code: "CHT-2026-02", nom: "Sophie Martin", type: "Particulier", vip: true, contact: "06 78 11 23 54", ville: "Olivet", marche: 38500, facture: 19250, encaisse: 19250, statut: "En cours", decennale: "SMABTP n°45-889" },
  { code: "CHT-2026-03", nom: "Mairie de Saint-Jean-de-Braye", type: "Pro", vip: false, contact: "Service Technique", ville: "Saint-Jean-de-Braye", marche: 87000, facture: 8700, encaisse: 0, statut: "Démarrage", decennale: "SMABTP n°45-889" },
];

export const CHIFFRAGE = [
  { lot: "Lot 01 · Démolition", des: "Dépose cloisons placo existantes", u: "m²", q: 45, mat: 90, h: 12, taux: 38.5, pv: 1650 },
  { lot: "Lot 02 · Maçonnerie", des: "Dalle béton armé ép. 12 cm (DTU 21)", u: "m³", q: 6, mat: 780, h: 18, taux: 42, pv: 3450 },
  { lot: "Lot 03 · Plâtrerie", des: "Cloison BA13 72/48 (DTU 25.41)", u: "m²", q: 62, mat: 1054, h: 28, taux: 38.5, pv: 4340 },
  { lot: "Lot 04 · Électricité", des: "Tableau + circuits NF C 15-100", u: "u", q: 1, mat: 1250, h: 22, taux: 45, pv: 4100 },
  { lot: "Lot 05 · Plomberie", des: "Réseau PER + évacuation PVC (DTU 60.1)", u: "ml", q: 38, mat: 620, h: 16, taux: 44, pv: 2580 },
  { lot: "Lot 06 · Carrelage", des: "Grès cérame 60×60 collé (DTU 52.2)", u: "m²", q: 48, mat: 1680, h: 30, taux: 40, pv: 5280 },
  { lot: "Lot 07 · Peinture", des: "Peinture acrylique mate 2 couches (DTU 59.1)", u: "m²", q: 180, mat: 540, h: 26, taux: 36, pv: 2650 },
];

export const AVENANTS = [
  { n: "AV-01", date: "2026-03-12", des: "Ajout prise RJ45 ×4 (NF C 15-100)", corps: "Électricité", ht: 680, delai: 1, statut: "Signé" },
  { n: "AV-02", date: "2026-04-02", des: "Faïence murale toute hauteur SDB (DTU 52.2)", corps: "Carrelage", ht: 1840, delai: 3, statut: "En attente" },
  { n: "AV-03", date: "2026-04-18", des: "Suppression dalle extérieure", corps: "Maçonnerie", ht: -2100, delai: -2, statut: "Signé" },
];

export const FACTURES = [
  { n: "SIT-2026-001", date: "2026-02-15", type: "Acompte", code: "CHT-2026-01", client: "SCI Immobilière Dupont", marche: 120000, av: 0.2, ht: 24000, tva: 0.2, statut: "Payée" },
  { n: "SIT-2026-002", date: "2026-03-30", type: "Situation", code: "CHT-2026-01", client: "SCI Immobilière Dupont", marche: 120000, av: 0.4, ht: 24000, tva: 0.2, statut: "En attente" },
  { n: "SIT-2026-003", date: "2026-03-05", type: "Acompte", code: "CHT-2026-02", client: "Sophie Martin", marche: 38500, av: 0.3, ht: 11550, tva: 0.1, statut: "Payée" },
  { n: "SIT-2026-004", date: "2026-04-10", type: "Situation", code: "CHT-2026-02", client: "Sophie Martin", marche: 38500, av: 0.5, ht: 7700, tva: 0.1, statut: "Payée" },
  { n: "SIT-2026-005", date: "2026-04-20", type: "Acompte", code: "CHT-2026-03", client: "Mairie de Saint-Jean-de-Braye", marche: 87000, av: 0.1, ht: 8700, tva: 0, statut: "Relance 2 LRAR" },
];

export const JALONS = [
  { n: 1, code: "CHT-2026-01", corps: "Démolition", des: "Curage et dépose cloisons RDC", comp: "Karim B.", debut: "2026-04-06", fin: "2026-04-10", statut: "Terminé" },
  { n: 2, code: "CHT-2026-01", corps: "Plâtrerie", des: "Montage cloisons BA13 étage", comp: "Julien R.", debut: "2026-04-13", fin: "2026-04-24", statut: "En cours" },
  { n: 3, code: "CHT-2026-02", corps: "Plomberie", des: "Réseau PER salle de bain", comp: "Mehdi A.", debut: "2026-04-20", fin: "2026-04-23", statut: "En cours" },
  { n: 4, code: "CHT-2026-02", corps: "Carrelage", des: "Pose grès cérame 60×60", comp: "Julien R.", debut: "2026-04-27", fin: "2026-05-05", statut: "Planifié" },
  { n: 5, code: "CHT-2026-03", corps: "Maçonnerie", des: "Coulage dalle béton préau", comp: "Karim B.", debut: "2026-05-04", fin: "2026-05-08", statut: "Planifié" },
];
