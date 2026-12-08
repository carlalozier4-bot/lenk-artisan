import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listBusiness } from "@/lib/btp.functions";
import { complianceSummary, type ComplianceLevel, type ComplianceRow } from "@/lib/compliance";
import type { BusinessRow, Company } from "@/types/btp";
import { DataTable, Panel, Status } from "./ui";

const TONE = { ok: "success", watch: "warning", bad: "danger", empty: "neutral" } as const;
const TEXT: Record<ComplianceLevel, string> = { ok: "À jour", watch: "À surveiller", bad: "Non conforme", empty: "À renseigner" };
const toRow = (r: BusinessRow): ComplianceRow => ({
  category: r.category, status: r.status,
  due_date: (r["due_date"] as string | null | undefined) ?? null,
  entry_date: (r["entry_date"] as string | null | undefined) ?? null,
});

export function CompliancePanel({ company }: { company: Company }) {
  const list = useServerFn(listBusiness);
  const safety = useQuery({ queryKey: ["business", company.id, "safety_duerp"], queryFn: () => list({ data: { companyId: company.id, table: "safety_duerp" } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const waste = useQuery({ queryKey: ["business", company.id, "waste_bsdd"], queryFn: () => list({ data: { companyId: company.id, table: "waste_bsdd" } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const failed = Boolean(safety.error || waste.error);
  const summary = complianceSummary({
    safety: (safety.data ?? []).map(toRow), waste: (waste.data ?? []).map(toRow),
    today: new Date().toISOString().slice(0, 10),
  });
  return (
    <Panel title="Conformité réglementaire BTP" subtitle="Calculée sur vos registres : rien n’est validé tant que rien n’est saisi" className="mt-6"
      actions={<Link to="/securite" className="text-xs font-medium text-primary underline">Ouvrir Sécurité</Link>}>
      {failed ? <p role="alert" className="p-4 text-sm text-destructive">Conformité indisponible.</p> : safety.isPending || waste.isPending ? <p role="status" className="p-4 text-sm">Chargement…</p> : (
        <DataTable
          rows={summary.items}
          cols={[
            { key: "label", label: "Obligation", render: (i) => i.label },
            { key: "value", label: "Situation", render: (i) => i.value },
            { key: "level", label: "Statut", render: (i) => <Status tone={TONE[i.level]}>{TEXT[i.level]}</Status> },
            { key: "note", label: "Détail", render: (i) => <span className="text-muted-foreground">{i.note}</span> },
          ]}
        />
      )}
    </Panel>
  );
}
