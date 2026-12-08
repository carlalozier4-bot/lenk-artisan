import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable, Kpi, KpiGrid, Panel } from "./ui";
import { getAdminVipOverview, setVipPlanLimit } from "@/lib/admin.functions";
import { eur } from "@/lib/fmt";

/** Administration : chantiers VIP inclus par offre et suppléments du mois (facturation du supplément à faire à la main pour l'instant). */
export function VipQuotaAdmin() {
  const read = useServerFn(getAdminVipOverview), save = useServerFn(setVipPlanLimit), qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-vip"], queryFn: () => read(), retry: false });
  const [vals, setVals] = useState<Record<string, string>>({}), [message, setMessage] = useState("");
  const limits = q.data?.limits ?? [], rows = q.data?.companies ?? [];
  const key = (plan: string, f: "inc" | "price") => `${plan}:${f}`;
  async function submit(plan: string, inc: number, cents: number) {
    setMessage("");
    try {
      await save({ data: { plan, included: Number(vals[key(plan, "inc")] ?? inc), extraPriceCents: Math.round(Number((vals[key(plan, "price")] ?? String(cents / 100)).replace(",", ".")) * 100) } });
      setVals((v) => Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith(`${plan}:`))));
      await qc.invalidateQueries({ queryKey: ["admin-vip"] }); setMessage("Réglage enregistré.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Enregistrement impossible"); }
  }
  return (
    <div className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">Chantiers VIP : inclus par offre et suppléments</h2>
      {q.error && <p role="alert" className="mb-3 text-destructive">Données VIP indisponibles.</p>}
      <KpiGrid>
        <Kpi label="Entreprises avec des chantiers VIP" value={String(rows.length)} />
        <Kpi label="Chantiers VIP activés ce mois" value={String(rows.reduce((s, r) => s + r.activated, 0))} />
        <Kpi label="Suppléments à facturer ce mois" value={eur((q.data?.totalExtraCents ?? 0) / 100)} tone={(q.data?.totalExtraCents ?? 0) > 0 ? "warning" : "success"} />
      </KpiGrid>
      <div className="mt-4"><Panel title="Quota de chaque offre" subtitle="Chantiers VIP inclus par mois, puis supplément unique par chantier activé au-delà.">
        <DataTable rows={limits} cols={[
          { key: "p", label: "Offre", render: (l) => l.plan },
          { key: "i", label: "Chantiers VIP inclus / mois", render: (l) => <Input aria-label={`Inclus ${l.plan}`} className="h-8 w-24" type="number" min={0} value={vals[key(l.plan, "inc")] ?? String(l.included_chantiers)} onChange={(e) => setVals((v) => ({ ...v, [key(l.plan, "inc")]: e.target.value }))} /> },
          { key: "e", label: "Supplément (€ par chantier)", render: (l) => <Input aria-label={`Supplément ${l.plan}`} className="h-8 w-24" inputMode="decimal" value={vals[key(l.plan, "price")] ?? String(l.extra_price_cents / 100)} onChange={(e) => setVals((v) => ({ ...v, [key(l.plan, "price")]: e.target.value }))} /> },
          { key: "s", label: "", render: (l) => <Button size="sm" variant="outline" disabled={vals[key(l.plan, "inc")] === undefined && vals[key(l.plan, "price")] === undefined} onClick={() => void submit(l.plan, l.included_chantiers, l.extra_price_cents)}>Enregistrer</Button> },
        ]} />
      </Panel></div>
      <div className="mt-4"><Panel title="Par entreprise (mois en cours)" subtitle="Activés ce mois, actifs en ce moment, supplément dû.">
        {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun chantier VIP pour l'instant.</p> :
          <DataTable rows={rows} cols={[
            { key: "n", label: "Entreprise", render: (r) => r.name },
            { key: "p", label: "Offre", render: (r) => r.plan },
            { key: "a", label: "Activés ce mois / inclus", render: (r) => <span className={r.extra > 0 ? "font-semibold text-warning" : ""}>{r.activated} / {r.included}</span> },
            { key: "c", label: "Actifs maintenant", align: "right", render: (r) => String(r.active) },
            { key: "x", label: "Supplément dû", align: "right", render: (r) => (r.extraCents ? eur(r.extraCents / 100) : "-") },
            { key: "b", label: "Facturation Stripe", render: (r) => (r.extra === 0 ? "-" : r.billingErrors > 0 ? <span className="font-semibold text-destructive">{r.billingErrors} en erreur</span> : r.billed >= r.extra ? "Facturé" : `${r.billed}/${r.extra} facturé`) },
          ]} />}
      </Panel></div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
    </div>
  );
}
