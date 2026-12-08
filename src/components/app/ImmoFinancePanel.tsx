import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Landmark, Percent, Receipt, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kpi, KpiGrid, Panel } from "./ui";
import { listBusiness } from "@/lib/btp.functions";
import { getFollowUp } from "@/lib/follow-up.functions";
import { listRecurringCharges } from "@/lib/cash-forecast.functions";
import { forecastCash, outstandingTTC } from "@/lib/cash-forecast";
import { useBankBalance } from "./useBankBalance";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;

/**
 * Bloc « Trésorerie, factures & TVA » du tableau de bord de l'agence : mêmes sources et mêmes calculs que les modules
 * Trésorerie, Factures et TVA du socle (une facture émise depuis une transaction y apparaît partout).
 */
export function ImmoFinancePanel({ company }: { company: Company }) {
  const list = useServerFn(listBusiness),
    readFollow = useServerFn(getFollowUp),
    readCharges = useServerFn(listRecurringCharges);
  const bank = useBankBalance(company);
  const invoices = useQuery({
    queryKey: ["business", company.id, "invoices"],
    queryFn: () => list({ data: { companyId: company.id, table: "invoices" } }),
  });
  const follow = useQuery({
    queryKey: ["follow-up", company.id],
    queryFn: () => readFollow({ data: { companyId: company.id } }),
  });
  const charges = useQuery({
    queryKey: ["recurring-charges", company.id],
    queryFn: () => readCharges({ data: { companyId: company.id } }),
  });
  const loading = invoices.isPending || follow.isPending || charges.isPending || bank.pending;
  const failed = Boolean(invoices.error || follow.error || charges.error);
  const show = (v: string) => (failed ? "—" : loading ? "…" : v);

  const today = new Date().toISOString().slice(0, 10),
    month = today.slice(0, 7),
    year = today.slice(0, 4);
  const rows = (invoices.data ?? []).map((r) => ({
    id: r.id,
    status: r.status,
    issue_date: (r["issue_date"] as string | null) ?? null,
    due_date: (r["due_date"] as string | null) ?? null,
    payable_ttc: num(r["payable_ttc"]),
    total_ttc: num(r["total_ttc"]),
    vat_amount: num(r["vat_amount"]),
    total_ht: num(r["total_ht"]),
  }));
  const receipts = follow.data?.receipts ?? [];
  const issued = rows.filter((r) => r.issue_date && r.status !== "Annulée");
  const issuedYear = issued.filter((r) => String(r.issue_date).startsWith(year));
  const outstanding = issued.reduce((s, r) => s + outstandingTTC(r, receipts), 0);
  const late = issued.filter(
    (r) => outstandingTTC(r, receipts) > 0 && r.due_date && r.due_date < today,
  ).length;
  const drafts = rows.filter((r) => r.status === "Brouillon").length;
  const vatMonth = issued
    .filter((r) => String(r.issue_date).startsWith(month))
    .reduce((s, r) => s + r.vat_amount, 0);
  const f = forecastCash({
    balance: bank.balance,
    today,
    invoices: rows,
    receipts,
    charges: charges.data ?? [],
    variableOut: [
      num(company.variable_outflow_30),
      num(company.variable_outflow_60),
      num(company.variable_outflow_90),
    ],
    cushion: company.safety_cushion,
  });
  const h90 = f.horizons.find((h) => h.days === 90);

  return (
    <Panel
      title="Trésorerie, factures & TVA"
      className="mt-6"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/tresorerie">Trésorerie</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/tva">TVA</Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/comptabilite">Comptabilité</Link>
          </Button>
        </div>
      }
    >
      <div className="p-4">
        <KpiGrid>
          <Kpi
            label="Solde bancaire"
            value={show(eur(bank.balance))}
            icon={Landmark}
            {...(h90 ? { hint: `Projeté à 90 j : ${eur(h90.balance)}` } : {})}
            tone={f.risk === "overdraft" ? "danger" : f.risk === "watch" ? "warning" : "success"}
          />
          <Kpi
            label={`Honoraires facturés ${year}`}
            value={show(eur(issuedYear.reduce((s, r) => s + r.total_ttc, 0)))}
            icon={Receipt}
            hint={`${eur(issuedYear.reduce((s, r) => s + r.total_ht, 0))} HT · ${drafts} facture(s) à émettre`}
          />
          <Kpi
            label="Reste à encaisser"
            value={show(eur(outstanding))}
            icon={Wallet}
            tone={late ? "warning" : "info"}
            hint={late ? `${late} facture(s) en retard` : "Aucun retard"}
          />
          <Kpi
            label="TVA collectée ce mois"
            value={show(eur(vatMonth))}
            icon={Percent}
            hint="Sur les factures émises ; détail dans Déclaration de TVA"
          />
        </KpiGrid>
        {failed && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            Données financières indisponibles.{" "}
            <Button
              variant="link"
              onClick={() => {
                void invoices.refetch();
                void follow.refetch();
                void charges.refetch();
              }}
            >
              Réessayer
            </Button>
          </p>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Une transaction facturée puis émise alimente automatiquement la trésorerie, le livre de
          recettes, la comptabilité et la TVA.
        </p>
      </div>
    </Panel>
  );
}
