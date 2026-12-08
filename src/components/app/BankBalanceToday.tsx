import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { readAdvancedFinance } from "@/lib/advanced-finance.functions";
import { bankBalanceOn } from "@/lib/advanced-finance";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";
import { Kpi, KpiGrid } from "./ui";

/** Solde bancaire du jour (le journal détaillé et le rapprochement vivent dans le Livre de comptes). */
export function BankBalanceToday({ company }: { company: Company }) {
  const read = useServerFn(readAdvancedFinance);
  const query = useQuery({ queryKey: ["advanced-finance", company.id], queryFn: () => read({ data: { companyId: company.id } }) });
  const today = new Date().toISOString().slice(0, 10), d = query.data;
  if (query.isPending) return <p role="status">Chargement du solde bancaire…</p>;
  if (query.error || !d) return <p role="alert">Solde bancaire indisponible.</p>;
  const accounts = d.accounts.map((a) => ({ id: a.id, opening_balance: Number(a.opening_balance) }));
  const tx = d.transactions.map((t) => ({ account_id: t.account_id, booked_on: t.booked_on, amount_ttc: Number(t.amount_ttc) }));
  return (
    <section aria-label="Solde bancaire du jour" className="mt-8">
      <KpiGrid>
        <Kpi label={`Solde bancaire au ${new Date(today).toLocaleDateString("fr-FR")}`} value={d.accounts.length ? eur(bankBalanceOn(accounts, tx, today)) : "Aucun compte"} {...(d.accounts.length > 1 ? { hint: `${d.accounts.length} comptes cumulés` } : {})} />
      </KpiGrid>
      <p className="mt-2 text-sm text-muted-foreground">Le détail des mouvements et le rapprochement avec vos factures et dépenses se trouvent dans <Link to="/livre-recettes" className="font-medium underline">Livre de comptes › Journal bancaire & rapprochement</Link>.</p>
    </section>
  );
}
