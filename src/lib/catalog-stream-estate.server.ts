import type { StreamProperty } from "./catalog-stream-estate";

const BASE = "https://api.stream.estate/documents/properties";
/** Petites pages : le fournisseur facture chaque bien récupéré, on ne les demande donc jamais en double. */
export const STREAM_PAGE_SIZE = 10;
export const STREAM_MAX_PAGES = 100;

export const streamConfigured = () => Boolean(process.env["STREAM_ESTATE_API_KEY"]);

export type StreamQuery = {
  transactionType: 0 | 1;
  zipcodes: string[];
  page: number;
  /** Première synchronisation : seulement les annonces actives. Ensuite : tout ce qui a changé (retraits compris). */
  since: string | null;
};

/** Une page de biens (10 max, facturés 0,01 € pièce par le fournisseur). La clé API reste côté serveur (variable d'environnement). */
export async function fetchStreamPage(
  q: StreamQuery,
): Promise<{ members: StreamProperty[]; hasNext: boolean; total: number }> {
  const key = process.env["STREAM_ESTATE_API_KEY"];
  if (!key) throw new Error("Fournisseur d'annonces non configuré.");
  const u = new URL(BASE);
  u.searchParams.set("transactionType", String(q.transactionType));
  for (const z of q.zipcodes) u.searchParams.append("includedZipcodes[]", z);
  u.searchParams.set("itemsPerPage", String(STREAM_PAGE_SIZE));
  u.searchParams.set("page", String(q.page));
  u.searchParams.set("order[updatedAt]", "asc");
  if (q.since) u.searchParams.set("fromUpdatedAt", q.since);
  else u.searchParams.set("expired", "false");
  const r = await fetch(u, {
    headers: { "X-API-KEY": key, Accept: "application/ld+json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (r.status === 401)
    throw new Error(
      "Clé du fournisseur refusée (401) : vérifiez STREAM_ESTATE_API_KEY dans Netlify.",
    );
  if (r.status === 402 || r.status === 403)
    throw new Error(
      `Accès refusé par le fournisseur (${r.status}) : crédit Stream Estate épuisé, abonnement suspendu ou clé sans droit sur cette API. Vérifiez votre compte sur stream.estate.`,
    );
  if (!r.ok) throw new Error(`Fournisseur indisponible (${r.status}).`);
  const j = (await r.json()) as {
    "hydra:member"?: StreamProperty[];
    "hydra:totalItems"?: number;
    "hydra:view"?: { "hydra:next"?: string };
  };
  const members = j["hydra:member"] ?? [];
  return {
    members,
    hasNext: Boolean(j["hydra:view"]?.["hydra:next"]),
    total: j["hydra:totalItems"] ?? members.length,
  };
}
