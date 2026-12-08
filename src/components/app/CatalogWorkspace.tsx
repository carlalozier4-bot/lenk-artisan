import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Heart, Home, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ToolStatusBadge } from "./ImmoAiTools";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import {
  PAGE_SIZE,
  getCatalogProperty,
  getCatalogStatus,
  listCatalog,
  setCatalogProcessing,
  syncCatalog,
  syncCatalogLive,
  saveCatalogZone,
  toggleCatalogFavorite,
  type CatalogFilters,
  type CatalogRow,
} from "@/lib/catalog.functions";
import {
  DPE_CLASSES,
  PROCESSING,
  PROPERTY_TYPES,
  TYPE_LABEL,
  portalLabel,
  priceChange,
  type Processing,
} from "@/lib/catalog";
import {
  collabCatalogList,
  collabCatalogProperty,
  collabCatalogStatus,
} from "@/lib/catalog-collab.functions";
import type { Company } from "@/types/btp";

const eur = (n: number | null | undefined) =>
  n == null
    ? "—"
    : n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const day = (v: string) => new Date(v).toLocaleDateString("fr-FR");
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");
const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
const ago = (v: string) => {
  const d = Math.max(0, Math.round((Date.now() - new Date(v).getTime()) / 86_400_000));
  return d === 0 ? "aujourd'hui" : d === 1 ? "hier" : `il y a ${d} j`;
};
const dpeColor: Record<string, string> = {
  A: "bg-green-600",
  B: "bg-green-500",
  C: "bg-lime-500",
  D: "bg-yellow-500",
  E: "bg-orange-500",
  F: "bg-orange-600",
  G: "bg-red-600",
};
const unit = (t: string) => (t === "location" ? " / mois" : "");

function Dpe({ c }: { c: string | null }) {
  if (!c) return <span className="text-xs text-muted-foreground">DPE ?</span>;
  return (
    <span
      className={`inline-grid h-6 w-6 place-items-center rounded text-xs font-bold text-white ${dpeColor[c] ?? "bg-muted"}`}
      title={`DPE ${c}`}
    >
      <span aria-label={`DPE ${c}`}>{c}</span>
    </span>
  );
}

function Variation({ r }: { r: Pick<CatalogRow, "first_price" | "current_price"> }) {
  const v = priceChange(r.first_price, r.current_price);
  if (!v) return null;
  return (
    <span className={`text-xs font-medium ${v < 0 ? "text-green-700" : "text-orange-600"}`}>
      {v < 0 ? "↓" : "↑"} {Math.abs(v).toLocaleString("fr-FR")} %
    </span>
  );
}

const defaults: CatalogFilters = {
  status: "active",
  sort: "recent",
  page: 0,
  transaction: "location",
};

/** Catalogue : tous les biens (location et vente) regroupés, sans doublons, avec leurs annonces par portail. */
export function CatalogWorkspace({
  company,
  collab = false,
}: {
  company: Pick<Company, "id">;
  collab?: boolean;
}) {
  const list = useServerFn(listCatalog),
    listC = useServerFn(collabCatalogList),
    statusC = useServerFn(collabCatalogStatus),
    status = useServerFn(getCatalogStatus),
    sync = useServerFn(syncCatalog),
    syncLive = useServerFn(syncCatalogLive),
    saveZone = useServerFn(saveCatalogZone),
    fav = useServerFn(toggleCatalogFavorite),
    qc = useQueryClient();
  const [f, setF] = useState<CatalogFilters>(defaults),
    [open, setOpen] = useState<string | null>(null),
    [msg, setMsg] = useState(""),
    [postal, setPostal] = useState(""),
    [more, setMore] = useState(false);
  const set = (p: Partial<CatalogFilters>) =>
    setF((c) => ({ ...c, ...p, page: "page" in p ? (p.page ?? 0) : 0 }));
  const st = useQuery({
    queryKey: ["catalog-status", company.id],
    queryFn: () => (collab ? statusC() : status({ data: { companyId: company.id } })),
  });
  const cid = collab ? (st.data as { companyId?: string } | undefined)?.companyId : company.id;
  const myLimit = collab
    ? (st.data as { limit?: number | null; used?: number } | undefined)
    : undefined;
  const q = useQuery({
    queryKey: ["catalog", company.id, f],
    queryFn: () =>
      collab
        ? listC({ data: { filters: f } })
        : list({ data: { companyId: company.id, filters: f } }),
    placeholderData: (prev) => prev,
  });
  const run = useMutation({
    mutationFn: async () => {
      const tot = {
        received: 0,
        duplicates: 0,
        created: 0,
        updated: 0,
        archived: 0,
        priceChanges: 0,
        skippedStale: 0,
      };
      if (!cid) throw new Error("Catalogue en cours de chargement, réessayez.");
      if (st.data?.mode === "live") {
        let pos: { phase?: number; page?: number } | null = {};
        let imported = 0;
        let exhausted = false;
        let capped = false;
        while (pos) {
          const r: Awaited<ReturnType<typeof syncLive>> = await syncLive({
            data: { companyId: cid!, ...pos },
          });
          for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += r.report[k];
          imported += r.imported;
          exhausted = r.exhausted;
          capped = r.capped;
          setMsg(`Synchronisation… ${r.label} · ${imported} annonce(s) suivie(s)`);
          pos = r.next;
        }
        return { round: 0, report: tot, exhausted, capped, imported };
      }
      let round: number | undefined;
      let offset = 0;
      for (;;) {
        const r = await sync({ data: { companyId: company.id, round, offset } });
        round = r.round;
        offset = r.next;
        for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += r.report[k];
        setMsg(`Synchronisation… ${Math.min(r.next, r.total)} / ${r.total} annonces`);
        if (r.done) return { round, report: tot };
      }
    },
    onSuccess: async (r) => {
      const p = r.report;
      const live = r as { exhausted?: boolean; capped?: boolean; imported?: number };
      setMsg(
        live.capped
          ? `Plafond mensuel atteint après ${live.imported ?? 0} annonce(s) : demandez au dirigeant de le relever, la synchronisation reprendra où elle s'est arrêtée.`
          : live.exhausted
            ? `Forfait épuisé après ${live.imported ?? 0} annonce(s) : achetez un pack (Paramètres → Forfaits IA), la synchronisation reprendra où elle s'est arrêtée.`
            : p.created + p.updated + p.priceChanges === 0
              ? "Catalogue déjà à jour : rien de nouveau (aucun doublon créé)."
              : `Synchronisation faite : ${p.created} nouveau(x) bien(s), ${p.priceChanges} changement(s) de prix, ${p.archived} annonce(s) retirée(s), ${p.duplicates} déjà connue(s).`,
      );
      await qc.invalidateQueries({ queryKey: ["catalog"] });
      await qc.invalidateQueries({ queryKey: ["catalog-status", company.id] });
    },
    onError: (e) => setMsg(errMsg(e)),
  });
  async function toggleFav(r: CatalogRow) {
    try {
      await fav({ data: { companyId: company.id, id: r.id, on: !r.favorite } });
      await qc.invalidateQueries({ queryKey: ["catalog", company.id] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  const rows = q.data?.rows ?? [],
    total = q.data?.total ?? 0,
    pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const filtered = JSON.stringify({ ...f, page: 0 }) !== JSON.stringify(defaults);
  const s = st.data;

  return (
    <div className="space-y-4">
      <PageHeader
        pole="Mandats & Transactions"
        title="Catalogue des annonces"
        description="Toutes les annonces de location et de vente regroupées en un seul bien, quel que soit le portail. Filtrez, mettez en favori, suivez les baisses de prix."
        actions={
          collab && (s?.mode !== "live" || myLimit?.limit == null) ? undefined : (
            <Button onClick={() => run.mutate()} disabled={run.isPending}>
              <RefreshCw className={run.isPending ? "animate-spin" : ""} />
              {run.isPending ? "Synchronisation…" : "Synchroniser"}
            </Button>
          )
        }
      />
      {s?.mode === "demo" && (
        <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
          <strong>Mode démonstration :</strong> les annonces affichées sont fictives. Elles servent
          à essayer le catalogue avant le raccordement à un fournisseur d'annonces (Melo, Stream
          Estate…). Chaque clic sur « Synchroniser » rejoue une mise à jour : nouveaux biens,
          baisses de prix, annonces retirées.
        </p>
      )}
      {s?.mode === "live" && !collab && <ToolStatusBadge companyId={company.id} tool="catalogue" />}
      {collab && s?.mode === "live" && (
        <p role="note" className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          Zone suivie : {s.zipcodes.length ? s.zipcodes.join(", ") : "à définir par le dirigeant"}.{" "}
          {myLimit?.limit != null
            ? `Votre plafond mensuel : ${myLimit.used ?? 0} / ${myLimit.limit} annonces importées.`
            : "Synchronisation réservée : demandez au dirigeant de vous fixer un plafond mensuel."}
        </p>
      )}
      {s?.mode === "live" && !collab && (
        <details className="rounded-md border px-3 py-2 text-sm" open={s.zipcodes.length === 0}>
          <summary className="cursor-pointer font-medium">
            Zone suivie : {s.zipcodes.length ? s.zipcodes.join(", ") : "à définir"}
          </summary>
          <form
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const raw = String(new FormData(e.currentTarget).get("zip") ?? "");
              const zipcodes = raw.split(/[\s,;]+/).filter(Boolean);
              void saveZone({ data: { companyId: company.id, zipcodes } })
                .then(() => qc.invalidateQueries({ queryKey: ["catalog-status", company.id] }))
                .then(() => setMsg("Zone enregistrée : cliquez sur « Synchroniser »."))
                .catch((err: unknown) => setMsg(errMsg(err)));
            }}
          >
            <Input
              name="zip"
              aria-label="Codes postaux suivis"
              placeholder="75011, 75012, 94300 (20 maximum)"
              defaultValue={s.zipcodes.join(", ")}
              className="w-80"
            />
            <Button type="submit" size="sm">
              Enregistrer
            </Button>
          </form>
        </details>
      )}
      {msg && (
        <p role="status" className="rounded bg-muted px-3 py-2 text-sm">
          {msg}
        </p>
      )}
      {
        <KpiGrid>
          <Kpi label="Biens suivis" value={String(s?.total ?? "…")} />
          <Kpi label="Encore en ligne" value={String(s?.active ?? "…")} tone="success" />
          <Kpi label="Résultats du filtre" value={String(total)} tone="info" />
          <Kpi label="Dernière synchro" value={s?.lastSyncAt ? day(s.lastSyncAt) : "Jamais"} />
        </KpiGrid>
      }

      <Panel title="Filtres">
        <div className="space-y-3 p-4 text-sm">
          <div className="flex flex-wrap items-end gap-3">
            <div
              className="flex overflow-hidden rounded-md border"
              role="group"
              aria-label="Type de transaction"
            >
              {(["location", "achat"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={f.transaction === t}
                  className={`px-4 py-2 ${f.transaction === t ? "bg-primary text-primary-foreground" : "bg-background"}`}
                  onClick={() => set({ transaction: t })}
                >
                  {t === "location" ? "Location" : "Achat"}
                </button>
              ))}
            </div>
            <div>
              <Label htmlFor="cat-type">Type de bien</Label>
              <select
                id="cat-type"
                className="native-select block"
                value={f.types?.[0] ?? ""}
                onChange={(e) =>
                  set({
                    types: e.target.value
                      ? [e.target.value as (typeof PROPERTY_TYPES)[number]]
                      : undefined,
                  })
                }
              >
                <option value="">Tous</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="cat-pmin">
                {f.transaction === "location" ? "Loyer min (€)" : "Budget min (€)"}
              </Label>
              <Input
                id="cat-pmin"
                className="w-28"
                inputMode="numeric"
                value={f.priceMin ?? ""}
                onChange={(e) => set({ priceMin: num(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="cat-pmax">
                {f.transaction === "location" ? "Loyer max (€)" : "Budget max (€)"}
              </Label>
              <Input
                id="cat-pmax"
                className="w-28"
                inputMode="numeric"
                value={f.priceMax ?? ""}
                onChange={(e) => set({ priceMax: num(e.target.value) })}
              />
            </div>
            <div>
              <Label htmlFor="cat-zip">Code postal</Label>
              <Input
                id="cat-zip"
                className="w-36"
                placeholder="75, 69003…"
                value={postal}
                onChange={(e) => {
                  setPostal(e.target.value);
                  const z = e.target.value.split(/[\s,;]+/).filter((x) => /^\d{2,5}$/.test(x));
                  set({ postalCodes: z.length ? z : undefined });
                }}
              />
            </div>
            <Button variant="ghost" size="sm" onClick={() => setMore(!more)}>
              {more ? "Moins de filtres" : "Plus de filtres"}
            </Button>
            {filtered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setF(defaults);
                  setPostal("");
                }}
              >
                Réinitialiser
              </Button>
            )}
          </div>
          {more && (
            <div className="flex flex-wrap items-end gap-3 border-t pt-3">
              <div>
                <Label htmlFor="cat-smin">Surface min (m²)</Label>
                <Input
                  id="cat-smin"
                  className="w-24"
                  inputMode="numeric"
                  value={f.surfaceMin ?? ""}
                  onChange={(e) => set({ surfaceMin: num(e.target.value) })}
                />
              </div>
              <div>
                <Label htmlFor="cat-smax">Surface max (m²)</Label>
                <Input
                  id="cat-smax"
                  className="w-24"
                  inputMode="numeric"
                  value={f.surfaceMax ?? ""}
                  onChange={(e) => set({ surfaceMax: num(e.target.value) })}
                />
              </div>
              <div>
                <Label htmlFor="cat-dpe">DPE</Label>
                <select
                  id="cat-dpe"
                  className="native-select block"
                  value={f.dpe?.[0] ?? ""}
                  onChange={(e) =>
                    set({
                      dpe: e.target.value
                        ? [e.target.value as (typeof DPE_CLASSES)[number]]
                        : undefined,
                    })
                  }
                >
                  <option value="">Tous</option>
                  {DPE_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="cat-status">Statut</Label>
                <select
                  id="cat-status"
                  className="native-select block"
                  value={f.status}
                  onChange={(e) => set({ status: e.target.value as CatalogFilters["status"] })}
                >
                  <option value="active">En ligne</option>
                  <option value="archived">Archivés</option>
                  <option value="all">Tous</option>
                </select>
              </div>
              <div>
                <Label htmlFor="cat-proc">Traitement</Label>
                <select
                  id="cat-proc"
                  className="native-select block"
                  value={f.processing ?? ""}
                  onChange={(e) =>
                    set({ processing: (e.target.value || undefined) as Processing | undefined })
                  }
                >
                  <option value="">Tous</option>
                  {Object.entries(PROCESSING).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-1 pb-2">
                <input
                  type="checkbox"
                  checked={Boolean(f.prestige)}
                  onChange={(e) => set({ prestige: e.target.checked || undefined })}
                />
                Prestige
              </label>
              <label className="flex items-center gap-1 pb-2">
                <input
                  type="checkbox"
                  checked={Boolean(f.favoritesOnly)}
                  onChange={(e) => set({ favoritesOnly: e.target.checked || undefined })}
                />
                Mes favoris
              </label>
            </div>
          )}
        </div>
      </Panel>

      <Panel
        title={`${total} bien${total > 1 ? "s" : ""}`}
        actions={
          <select
            aria-label="Trier par"
            className="native-select"
            value={f.sort}
            onChange={(e) => set({ sort: e.target.value as CatalogFilters["sort"] })}
          >
            <option value="recent">Plus récents</option>
            <option value="price_asc">Prix croissant</option>
            <option value="price_desc">Prix décroissant</option>
            <option value="oldest">En ligne depuis le plus longtemps</option>
          </select>
        }
      >
        {q.isPending && (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        )}
        {q.error && (
          <div className="p-4 text-sm">
            <p role="alert">{errMsg(q.error)}</p>
            <Button className="mt-2" variant="outline" onClick={() => q.refetch()}>
              Réessayer
            </Button>
          </div>
        )}
        {!q.isPending && !q.error && rows.length === 0 && (
          <p className="p-6 text-sm text-muted-foreground">
            {(s?.total ?? 0) === 0
              ? "Le catalogue est vide. Cliquez sur « Synchroniser » pour le remplir."
              : "Aucun bien ne correspond. Élargissez votre budget ou votre zone."}
          </p>
        )}
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 p-3 text-sm">
              <button
                type="button"
                onClick={() => setOpen(r.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-label={`Ouvrir ${r.title}`}
              >
                <Thumb url={r.photo_url} />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate">{r.title}</strong>
                  <span className="block text-muted-foreground">
                    {r.postal_code} · {TYPE_LABEL[r.property_type] ?? r.property_type}
                    {r.surface ? ` · ${r.surface} m²` : ""}
                    {r.rooms ? ` · ${r.rooms} p.` : ""}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {r.portals.length > 0
                      ? r.portals.map(portalLabel).join(", ")
                      : "Aucune annonce en ligne"}{" "}
                    · en ligne {ago(r.first_seen_at)}
                  </span>
                </span>
                <span className="hidden text-right sm:block">
                  <strong className="block">
                    {eur(r.current_price)}
                    {unit(r.transaction)}
                  </strong>
                  <Variation r={r} />
                </span>
                <Dpe c={r.dpe_class} />
                <span className="hidden w-24 text-right md:block">
                  {r.status === "archived" ? (
                    <Status tone="neutral">Archivé</Status>
                  ) : r.is_prestige ? (
                    <Status tone="warning">Prestige</Status>
                  ) : (
                    <Status tone="info">{PROCESSING[r.processing_status]}</Status>
                  )}
                </span>
              </button>
              {!collab && (
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={r.favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
                  aria-pressed={r.favorite}
                  onClick={() => void toggleFav(r)}
                >
                  <Heart className={r.favorite ? "fill-current text-red-500" : ""} />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {pages > 1 && (
          <div className="flex items-center justify-between border-t p-3 text-sm">
            <Button
              size="sm"
              variant="outline"
              disabled={f.page === 0}
              onClick={() => set({ page: f.page - 1 })}
            >
              Précédent
            </Button>
            <span>
              Page {f.page + 1} sur {pages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={f.page + 1 >= pages}
              onClick={() => set({ page: f.page + 1 })}
            >
              Suivant
            </Button>
          </div>
        )}
      </Panel>
      <PropertySheet company={company} id={open} collab={collab} onClose={() => setOpen(null)} />
    </div>
  );
}

function PriceChart({
  points,
  tr,
}: {
  points: { price: number; observed_at: string }[];
  tr: string;
}) {
  if (points.length < 2)
    return (
      <p className="text-sm text-muted-foreground">
        Pas encore de variation de prix : un seul relevé ({eur(points[0]?.price)}).
      </p>
    );
  const W = 520,
    H = 140,
    P = 28;
  const ps = points.map((p) => p.price),
    min = Math.min(...ps),
    max = Math.max(...ps),
    span = max - min || 1;
  const t0 = new Date(points[0]!.observed_at).getTime(),
    t1 = new Date(points[points.length - 1]!.observed_at).getTime() || t0 + 1;
  const x = (t: string) => P + ((new Date(t).getTime() - t0) / Math.max(t1 - t0, 1)) * (W - 2 * P);
  const y = (v: number) => H - P - ((v - min) / span) * (H - 2 * P);
  const path = points
    .map((p, i) => `${i ? "L" : "M"}${x(p.observed_at).toFixed(1)},${y(p.price).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Évolution du prix de ${eur(ps[0])} à ${eur(ps[ps.length - 1])}`}
      className="w-full max-w-xl"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" className="text-primary" />
      {points.map((p) => (
        <g key={p.observed_at + p.price}>
          <circle cx={x(p.observed_at)} cy={y(p.price)} r="4" className="fill-primary" />
          <text
            x={x(p.observed_at)}
            y={y(p.price) - 8}
            textAnchor="middle"
            fontSize="10"
            className="fill-current"
          >
            {eur(p.price)}
            {tr === "location" ? "/m" : ""}
          </text>
          <text
            x={x(p.observed_at)}
            y={H - 6}
            textAnchor="middle"
            fontSize="9"
            className="fill-muted-foreground"
          >
            {day(p.observed_at).slice(0, 5)}
          </text>
        </g>
      ))}
    </svg>
  );
}

function PropertySheet({
  company,
  id,
  collab,
  onClose,
}: {
  company: Pick<Company, "id">;
  id: string | null;
  collab: boolean;
  onClose: () => void;
}) {
  const get = useServerFn(getCatalogProperty),
    getC = useServerFn(collabCatalogProperty),
    setProc = useServerFn(setCatalogProcessing),
    qc = useQueryClient();
  const [note, setNote] = useState<{ id: string; v: string } | null>(null),
    [msg, setMsg] = useState("");
  const q = useQuery({
    queryKey: ["catalog-property", company.id, id],
    enabled: Boolean(id),
    queryFn: () =>
      collab ? getC({ data: { id: id! } }) : get({ data: { companyId: company.id, id: id! } }),
  });
  const d = q.data;
  async function save(status: Processing) {
    if (!d) return;
    setMsg("");
    try {
      await setProc({
        data: {
          companyId: company.id,
          id: d.property.id,
          status,
          note: note?.id === d.property.id ? note.v : d.property.note,
        },
      });
      setMsg("Enregistré.");
      await qc.invalidateQueries({ queryKey: ["catalog"] });
      await qc.invalidateQueries({ queryKey: ["catalog-property", company.id, id] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  const p = d?.property;
  return (
    <Dialog open={Boolean(id)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{p?.title ?? "Chargement…"}</DialogTitle>
          <DialogDescription>
            {p
              ? `${p.postal_code} · ${TYPE_LABEL[p.property_type] ?? p.property_type} · ${p.transaction === "location" ? "Location" : "Vente"}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {q.error && <p role="alert">{errMsg(q.error)}</p>}
        {p && d && (
          <div className="space-y-5 text-sm">
            {p.status === "archived" && (
              <p className="rounded bg-muted px-3 py-2">
                Ce bien n'est plus en ligne depuis le {day(p.last_seen_at)}. Les données sont
                conservées.
              </p>
            )}
            <div className="flex flex-wrap items-end gap-6">
              <div>
                <div className="text-3xl font-semibold">
                  {eur(p.current_price)}
                  <span className="text-base font-normal text-muted-foreground">
                    {unit(p.transaction)}
                  </span>
                </div>
                <Variation r={p} />
                {p.first_price != null && p.first_price !== p.current_price && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    (à l'origine {eur(p.first_price)})
                  </span>
                )}
              </div>
              <Dpe c={p.dpe_class} />
              {p.is_prestige && <Status tone="warning">Prestige</Status>}
            </div>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">Surface</dt>
                <dd>{p.surface ? `${p.surface} m²` : "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Pièces</dt>
                <dd>{p.rooms ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Ville</dt>
                <dd>{p.city}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Première annonce</dt>
                <dd>{day(p.first_seen_at)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Dernière mise à jour</dt>
                <dd>{day(p.last_seen_at)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Portails</dt>
                <dd>
                  {
                    new Set(d.listings.filter((l) => l.status === "active").map((l) => l.portal))
                      .size
                  }
                </dd>
              </div>
            </dl>
            <Gallery
              urls={[
                ...new Set(
                  [p.photo_url, ...d.listings.flatMap((l) => l.photos ?? [])].filter(Boolean),
                ),
              ].slice(0, 8)}
            />
            <section>
              <h3 className="mb-2 font-semibold">Historique de prix</h3>
              <PriceChart points={d.history} tr={p.transaction} />
            </section>
            <section>
              <h3 className="mb-2 font-semibold">Annonces sources ({d.listings.length})</h3>
              <ul className="divide-y rounded-md border">
                {d.listings.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
                    <span>
                      <strong>{portalLabel(l.portal)}</strong> · {eur(l.price)}
                      {unit(p.transaction)}
                      <span className="block text-xs text-muted-foreground">
                        {l.advertiser_type === "particulier"
                          ? "Particulier"
                          : l.advertiser_name || "Agence"}{" "}
                        · vue le {day(l.provider_updated_at)} · réf. {l.external_id}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Status tone={l.status === "active" ? "success" : "neutral"}>
                        {l.status === "active" ? "En ligne" : "Retirée"}
                      </Status>
                      {l.source_url ? (
                        <Button asChild size="sm" variant="outline">
                          <a href={l.source_url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink />
                            Voir l'annonce
                          </a>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Annonce de démonstration
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            {!collab && (
              <section className="space-y-2">
                <h3 className="font-semibold">Suivi interne</h3>
                <div className="flex flex-wrap gap-2">
                  {(Object.entries(PROCESSING) as [Processing, string][]).map(([k, v]) => (
                    <Button
                      key={k}
                      size="sm"
                      variant={p.processing_status === k ? "default" : "outline"}
                      onClick={() => void save(k)}
                    >
                      {v}
                    </Button>
                  ))}
                </div>
                <Label htmlFor="cat-note">Note interne</Label>
                <Textarea
                  id="cat-note"
                  maxLength={1000}
                  value={note?.id === p.id ? note.v : p.note}
                  onChange={(e) => setNote({ id: p.id, v: e.target.value })}
                  placeholder="Ex. : vendeur motivé, à rappeler jeudi"
                />
                <Button size="sm" variant="outline" onClick={() => void save(p.processing_status)}>
                  Enregistrer la note
                </Button>
                {msg && (
                  <p role="status" className="text-xs">
                    {msg}
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Photo d'annonce : si le portail la refuse ou si elle manque, on retombe sur l'icône. */
function Thumb({ url }: { url: string }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded bg-muted text-muted-foreground">
      {url && !bad ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => setBad(true)}
        />
      ) : (
        <Home className="h-5 w-5" />
      )}
    </span>
  );
}

function Gallery({ urls }: { urls: string[] }) {
  const [bad, setBad] = useState<Set<string>>(new Set());
  const ok = urls.filter((u) => !bad.has(u));
  if (ok.length === 0) return null;
  return (
    <section aria-label="Photos de l'annonce" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {ok.map((u) => (
        <img
          key={u}
          src={u}
          alt="Photo de l'annonce"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="aspect-[4/3] w-full rounded object-cover"
          onError={() => setBad((b) => new Set(b).add(u))}
        />
      ))}
    </section>
  );
}
