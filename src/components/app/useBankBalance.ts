import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { readAdvancedFinance } from "@/lib/advanced-finance.functions";
import { resolveBankBalance } from "@/lib/advanced-finance";
import type { Company } from "@/types/btp";

/** Solde bancaire unique pour toute l'appli (trésorerie, cockpit, fiscalité) : journal bancaire si un compte existe, sinon solde manuel.
 *  Même clé de cache que le journal : chaque mouvement ou import le met à jour partout. */
export function useBankBalance(company: Company) {
  const read = useServerFn(readAdvancedFinance);
  const q = useQuery({ queryKey: ["advanced-finance", company.id], queryFn: () => read({ data: { companyId: company.id } }), refetchInterval: 30_000, refetchOnWindowFocus: true });
  const today = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const r = resolveBankBalance(q.data?.accounts ?? [], q.data?.transactions ?? [], company.bank_balance, today);
  return { ...r, accounts: q.data?.accounts.length ?? 0, pending: q.isPending, failed: Boolean(q.error) };
}
