import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Newspaper, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkPlatformAdmin } from "@/lib/admin.functions";
import { getCompany } from "@/lib/btp.functions";
import { listTradeNews, refreshTradeNewsNow } from "@/lib/trade-news.functions";
import { concernsTrades, NEWS_CATEGORIES, NEWS_DISCLAIMER } from "@/lib/trade-news";
import { tradeLabel } from "@/lib/trades";
import { cn } from "@/lib/utils";
import { PageHeader, Panel } from "./ui";

const frDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
/** Lundi de la semaine de la date AAAA-MM-JJ : les actualités restent affichées par semaine, sans disparaître. */
const weekOf = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
const chip = (on: boolean) => cn("rounded-full border px-3 py-1 text-xs font-medium", on ? "border-primary bg-accent text-accent-foreground" : "bg-card text-muted-foreground hover:bg-muted");

/** « Veille de l’actualité automobile » : le journal d'actualités du négoce VO, filtré sur les activités de l'entreprise. */
export function RegulatoryWatch() {
  const list = useServerFn(listTradeNews), refresh = useServerFn(refreshTradeNewsNow), adminFn = useServerFn(checkPlatformAdmin), readCompany = useServerFn(getCompany), qc = useQueryClient();
  const news = useQuery({ queryKey: ["trade-news"], queryFn: () => list(), retry: false });
  const admin = useQuery({ queryKey: ["platform-admin"], queryFn: () => adminFn(), retry: false, staleTime: 600000 });
  const company = useQuery({ queryKey: ["company"], queryFn: () => readCompany(), staleTime: 60000 });
  const mine = company.data?.trade_keys ?? [];
  const hasTrades = mine.length > 0 && !mine.includes("tous");
  const [scope, setScope] = useState<"mine" | "all">("mine"), [cat, setCat] = useState<string>("Toutes"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [info, setInfo] = useState("");
  const auto = useRef(false);
  useEffect(() => {
    // Journal vide ou sans actualité depuis 3 jours : l'administrateur déclenche lui-même le premier remplissage, une seule fois par visite.
    if (auto.current || !admin.data?.admin || !news.data) return;
    const newest = news.data[0]?.published_on, stale = !newest || Date.now() - new Date(`${newest}T12:00:00Z`).getTime() > 3 * 86_400_000;
    if (stale) { auto.current = true; void run(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin.data, news.data]);
  const shown = useMemo(() => (news.data ?? []).filter((n) => (cat === "Toutes" || n.category === cat) && (scope === "all" || !hasTrades || concernsTrades(n, mine))), [news.data, cat, scope, hasTrades, mine]);
  async function run() {
    setBusy(true); setError(""); setInfo(""); let added = 0, found = 0, failed = 0;
    // Une catégorie à la fois : chaque recherche reste sous le délai de l'hébergeur.
    for (let k = 0; k < NEWS_CATEGORIES.length; k++) {
      setInfo(`Recherche ${k + 1}/${NEWS_CATEGORIES.length} : ${NEWS_CATEGORIES[k]}…`);
      try { const r = await refresh({ data: { category: k } }); added += r.added; found += r.found; await qc.invalidateQueries({ queryKey: ["trade-news"] }); } catch { failed++; }
    }
    const done = NEWS_CATEGORIES.length - failed;
    setInfo(found === 0 && !failed ? "Recherche terminée : rien de nouveau, le journal garde l’historique des derniers mois." : `${done} recherche${done > 1 ? "s" : ""} sur ${NEWS_CATEGORIES.length} terminée${done > 1 ? "s" : ""} : ${found} actualité${found > 1 ? "s" : ""} trouvée${found > 1 ? "s" : ""}, dont ${added} nouvelle${added > 1 ? "s" : ""}.`);
    if (failed) setError(`${failed} recherche${failed > 1 ? "s" : ""} sur ${NEWS_CATEGORIES.length} ${failed > 1 ? "ont" : "a"} échoué (délai dépassé ou service indisponible). Relancez pour compléter.`);
    setBusy(false);
  }
  return (
    <>
      <PageHeader pole="Conformité & Légal" title="Veille de l’actualité automobile" description="Le journal du négoce : livre de police, carte grise et SIV, TVA sur marge, contrôle technique, marché du VO, électrique, mis à jour chaque jour." />
      {admin.data?.admin && <div className="mb-4 flex flex-wrap items-center gap-3"><Button variant="outline" disabled={busy} onClick={() => void run()}><RefreshCw className={busy ? "animate-spin" : ""} />{busy ? "Recherche en cours…" : "Actualiser le journal maintenant"}</Button><span className="text-xs text-muted-foreground">Visible par vous seul (administrateur) ; le journal se met aussi à jour chaque matin.</span></div>}
      {error && <p role="alert" className="mb-4 text-destructive">{error}</p>}
      {info && <p role="status" className="mb-4 text-sm text-success">{info}</p>}
      <div className="mb-4 space-y-2">
        {hasTrades && <div className="flex flex-wrap items-center gap-1.5"><button className={chip(scope === "mine")} onClick={() => setScope("mine")}>Pour mes activités</button><button className={chip(scope === "all")} onClick={() => setScope("all")}>Tout l’automobile</button><span className="ml-2 text-xs text-muted-foreground">{mine.map(tradeLabel).join(" · ")}</span></div>}
        <div className="flex flex-wrap gap-1.5">{["Toutes", ...NEWS_CATEGORIES].map((c) => <button key={c} className={chip(cat === c)} onClick={() => setCat(c)}>{c}</button>)}</div>
      </div>
      {news.isPending && <p role="status">Chargement du journal…</p>}
      {news.error && <p role="alert" className="text-destructive">Le journal n’a pas pu être chargé.</p>}
      {news.data && shown.length === 0 && <Panel title="Aucune actualité à afficher"><div className="flex items-start gap-3 p-4 text-sm text-muted-foreground"><Newspaper className="mt-0.5 h-5 w-5 shrink-0" /><p>{news.data.length === 0 ? "Le journal se remplit chaque matin : les actualités restent ensuite affichées par semaine, aussi longtemps que vous voulez les lire." : "Aucune actualité pour ce filtre. Essayez « Tout l’automobile » ou « Toutes » les catégories."}</p></div></Panel>}
      <div className="space-y-3">
        {shown.map((n, i) => (
          <div key={n.id} className="space-y-3">
          {(i === 0 || weekOf(shown[i - 1]!.published_on) !== weekOf(n.published_on)) && <h2 className="pt-2 text-sm font-semibold text-muted-foreground">{weekOf(n.published_on) === weekOf(new Date().toISOString().slice(0, 10)) ? "Cette semaine" : `Semaine du ${frDate(weekOf(n.published_on))}`}</h2>}
          <article className="rounded-lg border bg-card p-4 shadow-card">
            <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"><span className="rounded-full bg-accent px-2 py-0.5 font-medium text-accent-foreground">{n.category}</span><span className="text-muted-foreground">{frDate(n.published_on)}</span>{n.source && <span className="text-muted-foreground">· {n.source}</span>}</div>
            <h2 className="font-semibold">{n.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{n.summary}</p>
            <a href={n.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-2 hover:underline">Lire l’article<ExternalLink className="h-3.5 w-3.5" /></a>
          </article>
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted-foreground">{NEWS_DISCLAIMER}</p>
    </>
  );
}
