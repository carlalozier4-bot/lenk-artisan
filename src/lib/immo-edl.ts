/** État des lieux pièce par pièce : vocabulaire commun à l'écran, au serveur et au PDF. */
export const EDL_STATES = ["", "Neuf", "Bon état", "État moyen", "Mauvais état"] as const;
export type EdlState = (typeof EDL_STATES)[number];
export const EDL_WORKS = ["", "Fonctionne", "Ne fonctionne pas"] as const;
export type EdlWorks = (typeof EDL_WORKS)[number];
export type EdlItem = {
  item: string;
  nature: string;
  state: EdlState;
  works: EdlWorks;
  note: string;
};

type Element = { name: string; works?: boolean; nature?: boolean };
const E = (name: string, o: Omit<Element, "name"> = {}): Element => ({ name, ...o });
const COMMON_END: Element[] = [
  E("Interrupteurs", { works: true }),
  E("Prises", { works: true }),
  E("Éclairage", { works: true }),
];
const WALLS = [
  E("Murs A"),
  E("Murs B"),
  E("Murs C"),
  E("Murs D"),
  E("Sol", { nature: true }),
  E("Plafond"),
];
export type RoomKind = "entree" | "sejour" | "cuisine" | "chambre" | "sdb" | "wc" | "annexe";
export const ROOM_ELEMENTS: Record<RoomKind, Element[]> = {
  entree: [
    ...WALLS,
    E("Porte palière", { works: true }),
    E("Plinthes"),
    E("Chauffage", { works: true }),
    ...COMMON_END,
  ],
  sejour: [
    ...WALLS,
    E("Plinthes"),
    E("Fenêtre(s)", { works: true }),
    E("Volets, stores", { works: true }),
    E("Chauffage", { works: true }),
    E("Placards"),
    ...COMMON_END,
  ],
  cuisine: [
    ...WALLS,
    E("Porte", { works: true }),
    E("Plinthes"),
    E("Fenêtre(s)", { works: true }),
    E("Volets, stores", { works: true }),
    E("Évier, robinetterie", { works: true }),
    E("Plan de travail"),
    E("Meubles de cuisine"),
    E("Plaques de cuisson", { works: true }),
    E("Four", { works: true }),
    E("Hotte", { works: true }),
    E("Réfrigérateur", { works: true }),
    E("Grille(s) de ventilation", { works: true }),
    E("Chauffage", { works: true }),
    ...COMMON_END,
  ],
  chambre: [
    ...WALLS,
    E("Porte", { works: true }),
    E("Plinthes"),
    E("Fenêtre(s)", { works: true }),
    E("Volets, stores", { works: true }),
    E("Placards"),
    E("Chauffage", { works: true }),
    ...COMMON_END,
  ],
  sdb: [
    ...WALLS,
    E("Porte", { works: true }),
    E("Plinthes"),
    E("Lavabo, vasque", { works: true }),
    E("Robinetterie", { works: true }),
    E("Baignoire / douche", { works: true }),
    E("Joints", { works: true }),
    E("Miroir, meuble"),
    E("Fenêtre", { works: true }),
    E("Grille(s) de ventilation", { works: true }),
    E("Chauffage / sèche-serviettes", { works: true }),
    ...COMMON_END,
  ],
  wc: [
    ...WALLS,
    E("Porte(s)", { works: true }),
    E("Plinthes"),
    E("WC", { works: true }),
    E("Abattant", { works: true }),
    E("Plomberie", { works: true }),
    E("Mécanisme de chasse d'eau", { works: true }),
    E("Joints", { works: true }),
    E("Fenêtre", { works: true }),
    E("Grille(s) de ventilation", { works: true }),
    ...COMMON_END,
  ],
  annexe: [
    E("Murs"),
    E("Sol", { nature: true }),
    E("Plafond"),
    E("Porte, serrure", { works: true }),
    E("Éclairage", { works: true }),
    E("Prises", { works: true }),
    E("Autres équipements"),
  ],
};
export function roomKind(name: string): RoomKind {
  const n = name.toLowerCase();
  if (/wc|toilette/.test(n)) return "wc";
  if (/bain|douche|eau/.test(n)) return "sdb";
  if (/cuisine/.test(n)) return "cuisine";
  if (/chambre|bureau/.test(n)) return "chambre";
  if (/s[ée]jour|salon|salle à manger|pi[eè]ce de vie/.test(n)) return "sejour";
  if (/entr[ée]e|couloir|hall/.test(n)) return "entree";
  return "annexe";
}
export const elementsFor = (room: string): Element[] => ROOM_ELEMENTS[roomKind(room)];
/** Anciennes valeurs (B / M / D) converties au nouveau vocabulaire. */
const LEGACY: Record<string, EdlState> = { B: "Bon état", M: "État moyen", D: "Mauvais état" };

export type EdlRoom = {
  id: string;
  inspection_id: string;
  room: string;
  position: number;
  transcript: string;
  items: EdlItem[];
  summary: string;
  photo_paths: string[];
  reviewed: boolean;
};
export const MAX_PHOTOS_PER_ROOM = 8;

/** Pièces proposées au départ, d'après le nombre de pièces principales du bien. */
export function defaultRooms(rooms: unknown): string[] {
  const n = Math.max(1, Math.round(Number(rooms ?? 2)) - 1);
  return [
    "Entrée / couloir",
    "Séjour",
    "Cuisine",
    ...Array.from({ length: Math.min(n, 5) }, (_, i) => `Chambre ${i + 1}`),
    "Salle de bains / salle d'eau",
    "WC",
    "Annexes (cave, parking, balcon, jardin)",
  ];
}

export const roomComplete = (r: Pick<EdlRoom, "photo_paths" | "reviewed">) =>
  r.photo_paths.length >= 1 && r.reviewed;

/** Normalise un tableau d'éléments (analyse IA ou saisie) : un élément par ligne de la liste de la pièce. */
export function normalizeItems(raw: unknown, room = ""): EdlItem[] {
  const list = Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [];
  return elementsFor(room).map((el) => {
    const f = list.find((x) => String(x?.["item"] ?? "") === el.name);
    const st = String(f?.["state"] ?? "");
    const w = String(f?.["works"] ?? "");
    return {
      item: el.name,
      nature: String(f?.["nature"] ?? "").slice(0, 80),
      state: (EDL_STATES as readonly string[]).includes(st) ? (st as EdlState) : (LEGACY[st] ?? ""),
      works: el.works && (EDL_WORKS as readonly string[]).includes(w) ? (w as EdlWorks) : "",
      note: String(f?.["note"] ?? "").slice(0, 300),
    };
  });
}
