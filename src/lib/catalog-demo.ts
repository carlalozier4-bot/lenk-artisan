import { type NormalizedListing, type Transaction } from "./catalog";

/**
 * Fournisseur de démonstration : annonces fictives (aucun portail réel) pour essayer le catalogue sans abonnement.
 * Tour 1 : import initial. Tour 2 : baisses de prix, retraits, nouveautés. Tour 3 : un retour de prix.
 * Rejouer un tour déjà intégré ne change rien (idempotence).
 */
const CITIES = [
  { city: "Paris 11e", zip: "75011", ppm2: 10200, rent: 31 },
  { city: "Lyon 3e", zip: "69003", ppm2: 5200, rent: 16 },
  { city: "Bordeaux", zip: "33000", ppm2: 4900, rent: 15 },
  { city: "Marseille 8e", zip: "13008", ppm2: 4600, rent: 15 },
  { city: "Nantes", zip: "44000", ppm2: 4300, rent: 14 },
  { city: "Lille", zip: "59000", ppm2: 3900, rent: 15 },
  { city: "Annecy", zip: "74000", ppm2: 6900, rent: 19 },
  { city: "Cannes", zip: "06400", ppm2: 9800, rent: 28 },
] as const;
const PORTALS = ["seloger", "leboncoin", "bienici", "pap", "logicimmo"] as const;
const DPE = ["B", "C", "C", "D", "D", "E", "F", "A", "G"] as const;

/** Générateur pseudo-aléatoire déterministe : la démo est identique à chaque lancement. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n, 9)).toISOString();

type Base = {
  i: number;
  tr: Transaction;
  type: "appartement" | "maison" | "local" | "parking";
  c: (typeof CITIES)[number];
  surface: number;
  rooms: number;
  dpe: string;
  price: number;
  portals: string[];
  agency: boolean;
};

function bases(): Base[] {
  const r = rng(42);
  const out: Base[] = [];
  for (let i = 0; i < 44; i++) {
    const c = CITIES[Math.floor(r() * CITIES.length)]!;
    const tr: Transaction = r() < 0.5 ? "location" : "achat";
    const luxe = c.zip === "06400" && r() < 0.6;
    const type = luxe
      ? "maison"
      : r() < 0.7
        ? "appartement"
        : r() < 0.7
          ? "maison"
          : r() < 0.5
            ? "local"
            : "parking";
    const parking = type === "parking";
    const surface = parking ? 12 : luxe ? 220 + Math.floor(r() * 180) : 22 + Math.floor(r() * 140);
    const rooms = parking ? 0 : Math.max(1, Math.round(surface / 28));
    const price = parking
      ? tr === "location"
        ? 90 + Math.floor(r() * 60)
        : 18000 + Math.floor(r() * 12000)
      : tr === "location"
        ? Math.round((surface * c.rent * (luxe ? 2.6 : 1)) / 10) * 10
        : Math.round((surface * c.ppm2 * (luxe ? 1.9 : 1) * (0.9 + r() * 0.25)) / 1000) * 1000;
    const n = r() < 0.4 ? 1 : r() < 0.6 ? 2 : 3;
    const ps = [...PORTALS].sort(() => r() - 0.5).slice(0, n);
    out.push({
      i,
      tr,
      type,
      c,
      surface,
      rooms,
      dpe: DPE[Math.floor(r() * DPE.length)]!,
      price,
      portals: ps,
      agency: r() < 0.65,
    });
  }
  return out;
}

function toListings(b: Base, round: number): NormalizedListing[] {
  const r = rng(1000 + b.i);
  let price = b.price;
  let expired = false;
  let updated = day(b.i % 5);
  // Tour 2 : baisse de prix pour un bien sur trois, retrait pour un bien sur neuf.
  if (round >= 2) {
    if (b.i % 3 === 0 && b.tr === "achat") {
      price = Math.round((b.price * 0.95) / 1000) * 1000;
      updated = day(12);
    }
    if (b.i % 3 === 0 && b.tr === "location") {
      price = Math.round((b.price * 0.96) / 10) * 10;
      updated = day(12);
    }
    if (b.i % 9 === 4) {
      expired = true;
      updated = day(12);
    }
  }
  if (round >= 3 && b.i % 6 === 0) {
    price = Math.round((price * 1.02) / 10) * 10;
    updated = day(20);
  }
  return b.portals.map((portal, k) => ({
    provider: "demo",
    portal,
    externalId: `DEMO-${b.i}-${portal}`,
    sourceUrl: "",
    transaction: b.tr,
    propertyType: b.type,
    title:
      b.type === "parking"
        ? `Parking sécurisé · ${b.c.city}`
        : `${b.type === "maison" ? "Maison" : b.type === "local" ? "Local" : "Appartement"} ${b.rooms > 0 ? `${b.rooms} pièce${b.rooms > 1 ? "s" : ""}` : ""} · ${b.c.city}`.replace(
            "  ",
            " ",
          ),
    city: b.c.city,
    postalCode: b.c.zip,
    // Un même bien est annoncé avec ±1 m² d'écart d'un portail à l'autre.
    surface: b.surface + (k === 1 ? 1 : k === 2 ? -1 : 0),
    rooms: b.rooms || null,
    dpe: b.type === "parking" || b.type === "local" ? null : b.dpe,
    price,
    photos: [],
    description: "Annonce de démonstration : données fictives pour essayer le catalogue.",
    advertiserType: k === 0 && !b.agency ? "particulier" : "agence",
    advertiserName:
      k === 0 && !b.agency
        ? "Particulier"
        : ["Agence du Centre", "Cabinet Lefèvre", "Immo Horizon"][Math.floor(r() * 3)]!,
    providerUpdatedAt: updated,
    expired,
  }));
}

/** Annonces fournies par la démonstration pour un tour donné (1 à 3). */
export function demoFeed(round: number): NormalizedListing[] {
  const upTo = Math.min(Math.max(round, 1), 3);
  // Le tour 2 ajoute aussi 4 nouveaux biens.
  const all = bases();
  const list = (upTo >= 2 ? all : all.slice(0, 40)).flatMap((b) => toListings(b, upTo));
  return list;
}
export const DEMO_ROUNDS = 3;
