import type { NormalizedListing, Transaction } from "./catalog";

/** Fournisseur Stream Estate : correspondance (pure, testable) entre un bien de son API et nos annonces normalisées. */
export const STREAM_PROVIDER = "stream_estate";

const TYPE: Record<number, string> = {
  0: "appartement",
  1: "maison",
  2: "immeuble",
  3: "parking",
  4: "local",
  5: "terrain",
  6: "local",
};

type Advert = {
  uuid?: string;
  title?: string;
  description?: string;
  price?: number;
  surface?: number;
  url?: string;
  pictures?: string[];
  picturesRemote?: string[];
  energy?: { category?: string } | null;
  publisher?: { name?: string; type?: number; category?: string } | null;
  contact?: { agency?: string } | null;
  updatedAt?: string;
  createdAt?: string;
};
export type StreamProperty = {
  uuid: string;
  title?: string;
  description?: string;
  transactionType?: number;
  propertyType?: number;
  price?: number;
  surface?: number;
  room?: number;
  city?: { name?: string; zipcode?: string } | null;
  pictures?: string[];
  expired?: boolean;
  updatedAt?: string;
  createdAt?: string;
  adverts?: Advert[];
};

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
const DPE = new Set(["A", "B", "C", "D", "E", "F", "G"]);

/** Un bien Stream Estate (déjà dédoublonné chez eux) devient une annonce par source ; `providerPropertyId` garde le regroupement. */
export function mapStreamProperty(p: StreamProperty): NormalizedListing[] {
  const transaction: Transaction = p.transactionType === 1 ? "location" : "achat";
  const adverts: Advert[] = p.adverts?.length ? p.adverts : [{}];
  return adverts.map((a): NormalizedListing => {
    const pub = a.publisher ?? null;
    const dpe = String(a.energy?.category ?? "").toUpperCase();
    const photos = [a.pictures, a.picturesRemote, p.pictures].find((x) => x?.length) ?? [];
    return {
      provider: STREAM_PROVIDER,
      portal: slug(pub?.name ?? "") || "autre",
      externalId: a.uuid ?? p.uuid,
      providerPropertyId: p.uuid,
      sourceUrl: a.url ?? "",
      transaction,
      propertyType: TYPE[p.propertyType ?? 0] ?? "appartement",
      title: a.title ?? p.title ?? "",
      city: p.city?.name ?? "",
      postalCode: p.city?.zipcode ?? "",
      surface: num(a.surface) ?? num(p.surface),
      rooms: num(p.room),
      dpe: DPE.has(dpe) ? dpe : null,
      price: num(a.price) ?? num(p.price),
      photos: photos.slice(0, 12),
      description: a.description ?? p.description ?? "",
      advertiserType: a.contact?.agency ? "agence" : pub?.type === 0 ? "particulier" : "autre",
      advertiserName: a.contact?.agency ?? pub?.name ?? "",
      providerUpdatedAt: a.updatedAt ?? p.updatedAt ?? p.createdAt ?? new Date().toISOString(),
      expired: Boolean(p.expired),
    };
  });
}
