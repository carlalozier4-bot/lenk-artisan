/** Base indicative de véhicules, engins et matériels du BTP : sert à pré-remplir une fiche (marque, modèle, permis/CACES).
 *  Les caractéristiques exactes (PTAC, puissance, CV) se vérifient sur la carte grise ou la fiche constructeur. */
export type FleetKind = "vehicule" | "engin" | "materiel";
export type CatalogEntry = { kind: FleetKind; category: string; brand: string; model: string; license: string };

const B = "Permis B (PTAC ≤ 3,5 t)";
const C1 = "Permis C1 (PTAC 3,5 à 7,5 t)";
const C = "Permis C (PTAC > 7,5 t)";
const R482 = (cat: string, label: string) => `CACES R482 cat. ${cat} (${label})`;
const R486 = (cat: string, label: string) => `CACES R486 cat. ${cat} (${label})`;
const none = "Aucun";

const v = (category: string, brand: string, models: string[], license: string): CatalogEntry[] => models.map((model) => ({ kind: "vehicule", category, brand, model, license }));
const e = (category: string, brand: string, models: string[], license: string): CatalogEntry[] => models.map((model) => ({ kind: "engin", category, brand, model, license }));
const m = (category: string, brand: string, models: string[], license = none): CatalogEntry[] => models.map((model) => ({ kind: "materiel", category, brand, model, license }));

export const FLEET_CATALOG: CatalogEntry[] = [
  ...v("Fourgon utilitaire", "Renault", ["Master", "Trafic", "Kangoo Van", "Express Van"], B),
  ...v("Fourgon utilitaire", "Peugeot", ["Boxer", "Expert", "Partner"], B),
  ...v("Fourgon utilitaire", "Citroën", ["Jumper", "Jumpy", "Berlingo Van"], B),
  ...v("Fourgon utilitaire", "Fiat", ["Ducato", "Scudo", "Doblò Cargo"], B),
  ...v("Fourgon utilitaire", "Ford", ["Transit", "Transit Custom", "Transit Connect"], B),
  ...v("Fourgon utilitaire", "Mercedes-Benz", ["Sprinter", "Vito", "Citan"], B),
  ...v("Fourgon utilitaire", "Volkswagen", ["Crafter", "Transporter", "Caddy Cargo"], B),
  ...v("Fourgon utilitaire", "Iveco", ["Daily"], B),
  ...v("Fourgon utilitaire", "Opel", ["Movano", "Vivaro", "Combo Cargo"], B),
  ...v("Fourgon utilitaire", "Toyota", ["Proace", "Proace City"], B),
  ...v("Fourgon utilitaire", "Nissan", ["Interstar", "Primastar"], B),
  ...v("Pick-up", "Ford", ["Ranger"], B),
  ...v("Pick-up", "Toyota", ["Hilux"], B),
  ...v("Pick-up", "Volkswagen", ["Amarok"], B),
  ...v("Pick-up", "Nissan", ["Navara"], B),
  ...v("Pick-up", "Isuzu", ["D-Max"], B),
  ...v("Pick-up", "Mitsubishi", ["L200"], B),
  ...v("Camion benne / plateau (3,5 à 7,5 t)", "Mitsubishi Fuso", ["Canter"], C1),
  ...v("Camion benne / plateau (3,5 à 7,5 t)", "Isuzu", ["N-Series"], C1),
  ...v("Camion porteur", "Renault Trucks", ["D", "D Wide", "C", "K"], C),
  ...v("Camion porteur", "Mercedes-Benz", ["Atego", "Arocs", "Actros"], C),
  ...v("Camion porteur", "Volvo", ["FM", "FMX", "FE"], C),
  ...v("Camion porteur", "Scania", ["P", "G"], C),
  ...v("Camion porteur", "DAF", ["LF", "CF", "XF"], C),
  ...v("Camion porteur", "MAN", ["TGM", "TGS"], C),
  ...v("Camion porteur", "Iveco", ["Eurocargo", "S-Way", "Trakker"], C),
  ...v("Remorque", "Hapert", ["Porte-engins", "Plateau"], "Permis BE / selon PTAC"),
  ...v("Remorque", "Humbaur", ["Porte-engins", "Benne"], "Permis BE / selon PTAC"),
  ...v("Remorque", "Ifor Williams", ["Plateau", "Benne"], "Permis BE / selon PTAC"),

  ...e("Mini-pelle", "Kubota", ["KX016-4", "KX019-4", "U27-4", "U17-3"], R482("A", "engins compacts")),
  ...e("Mini-pelle", "Yanmar", ["ViO17", "ViO25", "ViO33"], R482("A", "engins compacts")),
  ...e("Mini-pelle", "Takeuchi", ["TB216", "TB230", "TB250"], R482("A", "engins compacts")),
  ...e("Mini-pelle", "Bobcat", ["E19", "E26", "E35z"], R482("A", "engins compacts")),
  ...e("Mini-pelle", "Caterpillar", ["301.8", "302.7", "305 E2"], R482("A", "engins compacts")),
  ...e("Pelle hydraulique sur chenilles", "Caterpillar", ["320", "330", "336"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur chenilles", "Volvo", ["EC220E", "EC250E", "EC140E"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur chenilles", "Komatsu", ["PC210", "PC130", "PC240"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur chenilles", "Hitachi", ["ZX210", "ZX130", "ZX350"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur chenilles", "Liebherr", ["R 920", "R 914", "R 926"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur chenilles", "JCB", ["JS220", "JS130", "JS160"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur pneus", "Liebherr", ["A 914", "A 918"], R482("B1", "engins d'extraction")),
  ...e("Pelle hydraulique sur pneus", "Volvo", ["EW160E", "EW180E"], R482("B1", "engins d'extraction")),
  ...e("Chargeuse-pelleteuse", "JCB", ["3CX", "4CX", "3CX Compact"], R482("C1", "engins de chargement")),
  ...e("Chargeuse-pelleteuse", "Caterpillar", ["428", "432", "444"], R482("C1", "engins de chargement")),
  ...e("Chargeuse-pelleteuse", "Case", ["580 ST", "695 ST"], R482("C1", "engins de chargement")),
  ...e("Chargeuse-pelleteuse", "New Holland", ["B115", "B110"], R482("C1", "engins de chargement")),
  ...e("Chargeuse sur pneus", "Caterpillar", ["930", "950 GC", "966"], R482("C1", "engins de chargement")),
  ...e("Chargeuse sur pneus", "Volvo", ["L60H", "L90H", "L120H"], R482("C1", "engins de chargement")),
  ...e("Chargeuse sur pneus", "Komatsu", ["WA270", "WA320"], R482("C1", "engins de chargement")),
  ...e("Chargeuse sur pneus", "JCB", ["427", "437"], R482("C1", "engins de chargement")),
  ...e("Chargeuse compacte (skid steer)", "Bobcat", ["S510", "S650", "T590"], R482("A", "engins compacts")),
  ...e("Chargeuse compacte (skid steer)", "Kubota", ["SVL75-2", "SVL97-2"], R482("A", "engins compacts")),
  ...e("Chariot télescopique", "Manitou", ["MT 625", "MT 1030", "MT 1840", "MLT 630", "MLT 741"], R482("F", "chariots de manutention tout-terrain")),
  ...e("Chariot télescopique", "Merlo", ["P 27.6", "P 40.7"], R482("F", "chariots de manutention tout-terrain")),
  ...e("Chariot télescopique", "JCB", ["535-95", "540-140"], R482("F", "chariots de manutention tout-terrain")),
  ...e("Dumper de chantier", "Wacker Neuson", ["DW90", "6001", "9503"], R482("A", "engins compacts") + " ou E selon le gabarit"),
  ...e("Dumper articulé / tombereau", "Volvo", ["A30G", "A40G"], R482("E", "engins de transport")),
  ...e("Dumper articulé / tombereau", "Caterpillar", ["725", "730"], R482("E", "engins de transport")),
  ...e("Compacteur", "Bomag", ["BW 120", "BW 135", "BW 213"], R482("D", "engins de compactage")),
  ...e("Compacteur", "Hamm", ["HD 10", "HD 13", "H 11"], R482("D", "engins de compactage")),
  ...e("Compacteur", "Dynapac", ["CC1200", "CA2500"], R482("D", "engins de compactage")),
  ...e("Niveleuse", "Caterpillar", ["120", "140"], R482("C3", "engins de nivellement")),
  ...e("Nacelle ciseaux", "Genie", ["GS-1932", "GS-2646", "GS-3246"], R486("A", "élévation verticale")),
  ...e("Nacelle ciseaux", "Haulotte", ["Compact 10", "Optimum 8", "Star 10"], R486("A", "élévation verticale")),
  ...e("Nacelle ciseaux", "JLG", ["1930ES", "2646ES", "3246ES"], R486("A", "élévation verticale")),
  ...e("Nacelle élévatrice articulée / télescopique", "Haulotte", ["HA16 RTJ", "HA20 RTJ", "HT 23"], R486("B", "élévation multidirectionnelle")),
  ...e("Nacelle élévatrice articulée / télescopique", "Genie", ["Z-45", "Z-60", "S-65"], R486("B", "élévation multidirectionnelle")),
  ...e("Nacelle élévatrice articulée / télescopique", "JLG", ["450AJ", "600S", "660SJ"], R486("B", "élévation multidirectionnelle")),
  ...e("Nacelle sur camion", "Multitel", ["MX 200", "MX 250"], R486("C", "sur porteur") + " + permis du porteur"),
  ...e("Chariot élévateur", "Linde", ["H25", "H35", "E20"], "CACES R489 (chariots de manutention automoteurs à conducteur porté)"),
  ...e("Chariot élévateur", "Toyota", ["Traigo 80", "8FD25"], "CACES R489 (chariots de manutention automoteurs à conducteur porté)"),
  ...e("Chariot élévateur", "Still", ["RX 70", "RX 60"], "CACES R489 (chariots de manutention automoteurs à conducteur porté)"),
  ...e("Grue de chargement (sur camion)", "Hiab", ["X-HiPro 168", "XS 166"], "CACES R490 (grues de chargement)"),
  ...e("Grue de chargement (sur camion)", "Palfinger", ["PK 14.502", "PK 12.002"], "CACES R490 (grues de chargement)"),
  ...e("Grue à tour", "Potain", ["MC 85", "MCT 85", "Igo 21"], "CACES R487 (grues à tour)"),

  ...m("Bétonnière", "Altrad", ["Lescha 160", "Lescha 190", "Lescha 250"]),
  ...m("Groupe électrogène", "Atlas Copco", ["QES 20", "QAS 40"]),
  ...m("Groupe électrogène", "SDMO", ["R 22", "Technic 6500", "RENTAL POWER 33"]),
  ...m("Groupe électrogène", "Pramac", ["GSW 22", "P 6000"]),
  ...m("Compresseur", "Atlas Copco", ["XAS 88", "XAS 97", "GA 7"]),
  ...m("Compresseur", "Ingersoll Rand", ["P 185", "P 260"]),
  ...m("Brise-béton / marteau-piqueur", "Hilti", ["TE 1000-AVR", "TE 3000-AVR", "TE 2000-AVR"]),
  ...m("Brise-béton / marteau-piqueur", "Makita", ["HM1214C", "HM1307C"]),
  ...m("Perforateur / burineur", "Hilti", ["TE 30", "TE 60", "TE 70"]),
  ...m("Perforateur / burineur", "Makita", ["HR2470", "HR5202C"]),
  ...m("Perforateur / burineur", "Bosch Professional", ["GBH 2-26", "GBH 5-40"]),
  ...m("Laser / niveau", "Leica", ["Rugby 640", "Lino L2P5"]),
  ...m("Laser / niveau", "Topcon", ["RL-H5A", "RL-SV2S"]),
  ...m("Découpeuse thermique", "Stihl", ["TS 420", "TS 500i", "TS 700"]),
  ...m("Découpeuse thermique", "Husqvarna", ["K 770", "K 970"]),
  ...m("Scie à eau / scie de table", "Husqvarna", ["TS 60 R", "FS 400"]),
  ...m("Plaque vibrante", "Wacker Neuson", ["WP 1550", "WPU 1550", "DPU 3750"]),
  ...m("Plaque vibrante", "Bomag", ["BVP 10/36", "BPR 35/60"]),
  ...m("Pilonneuse", "Wacker Neuson", ["BS 60-4", "BS 50-2"]),
  ...m("Nettoyeur haute pression", "Kärcher", ["HD 10/25", "HD 6/15", "HDS 9/18"]),
  ...m("Pompe à eau / vide-cave", "Honda", ["WB30XT", "WT30X"]),
  ...m("Échafaudage", "Layher", ["Allround", "Blitz"]),
  ...m("Échafaudage", "Altrad", ["Plettac", "Mostostal"]),
  ...m("Étais, banches, coffrages", "Peri", ["UP Flex", "Trio", "Maximo"]),
  ...m("Étais, banches, coffrages", "Doka", ["Frami", "Framax Xlife"]),
  ...m("Mélangeur / malaxeur", "Collomix", ["Xo 1", "Xo 55"]),
  ...m("Aspirateur de chantier", "Festool", ["CTL 36", "CTM 48"]),
  ...m("Aspirateur de chantier", "Kärcher", ["NT 70/2", "NT 80/1"]),
];

export const KIND_LABEL: Record<FleetKind, string> = { vehicule: "Véhicule", engin: "Engin", materiel: "Matériel" };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Recherche tolérante : tous les mots saisis doivent se retrouver dans « marque modèle catégorie ». */
export function searchCatalog(query: string, kind?: FleetKind, limit = 12): CatalogEntry[] {
  const words = norm(query).split(/[\s,;/-]+/).filter(Boolean);
  if (!words.length) return [];
  return FLEET_CATALOG.filter((c) => (!kind || c.kind === kind) && words.every((w) => norm(`${c.brand} ${c.model} ${c.category}`).includes(w))).slice(0, limit);
}
export const catalogName = (c: CatalogEntry) => `${c.brand} ${c.model}`;
