import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { aday, useArtRefs } from "./ArtisanModule";
import { getArtBankBalance, saveArtBankBalance } from "@/lib/artisan.functions";
import { treasuryForecast, type CashEvent } from "@/lib/artisan";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

/** Trésorerie de l'atelier : solde d'aujourd'hui (J0) et les 90 jours qui viennent, à partir des données du logiciel. */
export function ArtisanTreasury({ company }: { company: Company }) {
  const read = useServerFn(getArtBankBalance),
    save = useServerFn(saveArtBankBalance);
  const qc = useQueryClient();
  const bank = useQuery({
    queryKey: ["art-bank", company.id],
    queryFn: () => read({ data: { companyId: company.id } }),
  });
  const refs = useArtRefs(company.id, [
    "art_receipts_book",
    "art_expenses",
    "art_orders",
    "art_documents",
    "art_fixed_costs",
    "art_monthly",
  ]);
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (bank.data?.balance != null) setInput(String(bank.data.balance));
  }, [bank.data?.balance]);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const f = useMemo(
    () =>
      treasuryForecast({
        today,
        balance: bank.data?.balance ?? null,
        balanceOn: bank.data?.on ?? null,
        receipts: refs.data?.art_receipts_book ?? [],
        expenses: refs.data?.art_expenses ?? [],
        orders: refs.data?.art_orders ?? [],
        documents: refs.data?.art_documents ?? [],
        fixedCosts: refs.data?.art_fixed_costs ?? [],
        monthly: refs.data?.art_monthly ?? [],
      }),
    [today, bank.data, refs.data],
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = Number(input.replace(",", "."));
    if (!Number.isFinite(v)) return setMsg("Montant non reconnu.");
    try {
      await save({ data: { companyId: company.id, balance: v } });
      await qc.invalidateQueries({ queryKey: ["art-bank", company.id] });
      setMsg("Solde enregistré : il se met à jour tout seul avec vos ventes et vos dépenses.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Enregistrement impossible");
    }
  }
  const loading = bank.isPending || refs.isPending;
  const tone = (v: number) => (v < 0 ? "danger" : "default");
  return (
    <>
      <PageHeader
        pole="Argent"
        title="Trésorerie & 90 jours"
        description="Ce que vous avez aujourd'hui sur le compte de l'atelier, et ce qui va entrer et sortir dans les 90 prochains jours."
      />
      <Panel title={`Aujourd'hui · ${aday(today)}`}>
        <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-end gap-3 p-5">
          <div>
            <Label htmlFor="bank-bal">Solde de votre compte bancaire (€)</Label>
            <Input
              id="bank-bal"
              inputMode="decimal"
              className="mt-1 w-48"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ex. 250"
            />
          </div>
          <Button type="submit">Enregistrer le solde</Button>
          <p className="w-full text-xs text-muted-foreground">
            {bank.data?.on
              ? `Saisi le ${aday(bank.data.on)}. Depuis : +${eur(f.cashedSince)} encaissés, −${eur(f.spentSince)} dépensés (d'après le livre des recettes et les dépenses).`
              : "Regardez votre appli bancaire et notez le solde une fois : ensuite il se met à jour avec vos ventes et vos dépenses. Mettez-le à jour de temps en temps."}
          </p>
          {msg && (
            <p role="status" className="w-full text-sm">
              {msg}
            </p>
          )}
        </form>
      </Panel>
      <KpiGrid>
        <Kpi
          label="Aujourd'hui (J0)"
          value={loading ? "…" : f.today == null ? "à saisir" : eur(f.today)}
          tone={f.today != null ? tone(f.today) : "warning"}
        />
        <Kpi label="Dans 30 jours" value={loading ? "…" : eur(f.in30)} tone={tone(f.in30)} />
        <Kpi label="Dans 90 jours" value={loading ? "…" : eur(f.in90)} tone={tone(f.in90)} />
        <Kpi
          label="Point le plus bas"
          value={loading ? "…" : `${eur(f.low.balance)} · ${aday(f.low.date)}`}
          tone={tone(f.low.balance)}
        />
      </KpiGrid>
      <Panel
        title="Les 90 prochains jours"
        subtitle="Commandes en attente (encaissées sous 7 jours), factures émises (sous 30 jours), charges fixes, URSSAF à payer."
      >
        {loading ? (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        ) : f.rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Rien de prévu : ajoutez vos charges fixes (abonnements, assurance…) pour voir venir.
          </p>
        ) : (
          <DataTable<CashEvent & { balance: number }>
            rows={f.rows.map((r, i) => ({ ...r, id: String(i) }))}
            cols={[
              { key: "date", label: "Date", render: (r) => aday(r.date) },
              { key: "label", label: "Quoi", render: (r) => r.label },
              {
                key: "kind",
                label: "Type",
                render: (r) => (
                  <Status tone={r.amount >= 0 ? "success" : "neutral"}>{r.kind}</Status>
                ),
              },
              {
                key: "amount",
                label: "Montant",
                align: "right",
                render: (r) => (r.amount >= 0 ? `+${eur(r.amount)}` : `−${eur(-r.amount)}`),
              },
              {
                key: "balance",
                label: "Solde prévu",
                align: "right",
                render: (r) => (
                  <span className={r.balance < 0 ? "text-destructive" : ""}>{eur(r.balance)}</span>
                ),
              },
            ]}
          />
        )}
      </Panel>
    </>
  );
}
