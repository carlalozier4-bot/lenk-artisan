import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, Panel, DataTable, KpiGrid, Kpi } from "@/components/app/ui";
import { checkPlatformAdmin, getAdminAiOverview, setCompanyQuota, setPlanQuota } from "@/lib/admin.functions";
import { eur } from "@/lib/fmt";
import { PayrollRatesAdmin } from "@/components/app/PayrollRatesAdmin";
import { VipQuotaAdmin } from "@/components/app/VipQuotaAdmin";
import { OwnerProfilesAdmin } from "@/components/app/OwnerProfilesAdmin";
import { ProfileLocksAdmin } from "@/components/app/ProfileLocksAdmin";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Administration — LENK OS" }, { name: "robots", content: "noindex" }] }),
  component: AdminPage,
});

function AdminPage() {
  const check = useServerFn(checkPlatformAdmin), overview = useServerFn(getAdminAiOverview);
  const saveCompany = useServerFn(setCompanyQuota), savePlan = useServerFn(setPlanQuota), qc = useQueryClient();
  const admin = useQuery({ queryKey: ["platform-admin"], queryFn: () => check(), retry: false });
  const data = useQuery({ queryKey: ["admin-ai"], queryFn: () => overview(), enabled: admin.data?.admin === true, retry: false });
  const [values, setValues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  if (admin.isLoading) return <p role="status" className="p-6">Chargement…</p>;
  if (!admin.data?.admin) return <p role="alert" className="p-6">Accès réservé à l’administrateur de la plateforme.</p>;

  async function run(key: string, action: () => Promise<unknown>, ok: string) {
    setMessage("");
    try { await action(); setValues((v) => { const { [key]: _drop, ...rest } = v; return rest; }); await qc.invalidateQueries({ queryKey: ["admin-ai"] }); setMessage(ok); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Enregistrement impossible"); }
  }

  const companies = data.data?.companies ?? [];
  const totalUsed = companies.reduce((s, c) => s + c.used, 0);
  const totalCost = companies.reduce((s, c) => s + c.costEur, 0);
  const atLimit = companies.filter((c) => !c.unlimited && c.used >= c.quota).length;

  return (
    <>
      <PageHeader pole="Administration" title="Consommation IA par entreprise" description="Mois en cours (fuseau Paris). Les quotas se renouvellent le 1er du mois. Coût = estimation indicative." />
      <KpiGrid>
        <Kpi label="Entreprises" value={String(companies.length)} />
        <Kpi label="Lectures ce mois-ci" value={String(totalUsed)} />
        <Kpi label="Coût IA estimé" value={eur(totalCost)} tone="info" />
        <Kpi label="Quota atteint" value={String(atLimit)} tone={atLimit ? "warning" : "success"} />
      </KpiGrid>
      {message && <p role="status" className="mb-4 text-sm">{message}</p>}
      {data.error && <p role="alert" className="mb-4 text-sm text-destructive">{data.error instanceof Error ? data.error.message : "Chargement impossible"}</p>}
      <Panel title="Quota mensuel de chaque offre" subtitle="Appliqué à toutes les entreprises de l’offre, sauf quota personnalisé.">
        <DataTable rows={data.data?.plans ?? []} cols={[
          { key: "plan", label: "Offre", render: (p) => <span className="font-medium">{p.label ?? p.plan}</span> },
          { key: "q", label: "Lectures par mois", render: (p) => (
            <span className="flex items-center gap-2">
              <Input aria-label={`Quota ${p.plan}`} className="h-8 w-24" type="number" min={0} value={values[`plan:${p.plan}`] ?? String(p.monthly_quota)} onChange={(e) => setValues((v) => ({ ...v, [`plan:${p.plan}`]: e.target.value }))} />
              <Button size="sm" variant="outline" disabled={values[`plan:${p.plan}`] === undefined} onClick={() => run(`plan:${p.plan}`, () => savePlan({ data: { plan: p.plan, quota: Number(values[`plan:${p.plan}`]) } }), "Quota de l’offre enregistré.")}>Enregistrer</Button>
            </span>) },
        ]} />
      </Panel>
      <div className="mt-5" />
      <Panel title="Entreprises">
        <DataTable rows={companies} cols={[
          { key: "n", label: "Entreprise", render: (c) => <span className="font-medium">{c.name}</span> },
          { key: "p", label: "Offre", render: (c) => c.plan ?? "essai" },
          { key: "u", label: "Utilisé / quota", render: (c) => c.unlimited ? <span>{c.used} · illimitée</span> : <span className={c.used >= c.quota ? "font-semibold text-destructive" : ""}>{c.used} / {c.quota}</span> },
          { key: "cr", label: "Achetées en réserve", render: (c) => String(c.credits) },
          { key: "co", label: "Coût estimé", render: (c) => eur(c.costEur) },
          { key: "o", label: "Quota personnalisé", render: (c) => (
            <span className="flex items-center gap-2">
              <Input aria-label={`Quota personnalisé ${c.name}`} className="h-8 w-24" type="number" min={0} placeholder={c.override === null ? "offre" : ""} value={values[`co:${c.id}`] ?? (c.override === null ? "" : String(c.override))} onChange={(e) => setValues((v) => ({ ...v, [`co:${c.id}`]: e.target.value }))} />
              <Button size="sm" variant="outline" disabled={values[`co:${c.id}`] === undefined} onClick={() => { const raw = values[`co:${c.id}`] ?? ""; void run(`co:${c.id}`, () => saveCompany({ data: { companyId: c.id, quota: raw.trim() === "" ? null : Number(raw) } }), raw.trim() === "" ? "Quota de l’offre rétabli." : "Quota personnalisé enregistré."); }}>Enregistrer</Button>
            </span>) },
        ]} />
      </Panel>
      <div className="mt-6"><PayrollRatesAdmin /></div>
      <VipQuotaAdmin />
      <OwnerProfilesAdmin />
      <ProfileLocksAdmin />
      <p className="mt-4 text-xs text-muted-foreground">Laisser le quota personnalisé vide = quota de l’offre. Tarifs d’estimation modifiables dans src/lib/admin-cost.ts.</p>
    </>
  );
}
