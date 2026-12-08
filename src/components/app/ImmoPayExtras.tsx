import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { applyImmoPayExtras, getImmoPayExtras, type PayExtra } from "@/lib/immo-pay.functions";
import { generatePayslips } from "@/lib/payroll.functions";
import { downloadContract } from "@/lib/immo-contracts-pdf";
import { eur } from "@/lib/fmt";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

/** Paie de l'agence : base fixe + commission (salariés), rétrocessions (indépendants), frais km. */
export function ImmoPayExtras({ companyId, period }: { companyId: string; period: string }) {
  const read = useServerFn(getImmoPayExtras),
    apply = useServerFn(applyImmoPayExtras),
    gen = useServerFn(generatePayslips),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["immo-pay-extras", companyId, period],
    queryFn: () => read({ data: { companyId, period } }),
  });
  const [msg, setMsg] = useState("");
  async function go(r: PayExtra) {
    setMsg("");
    try {
      const x = await apply({ data: { companyId, period, employeeId: r.employeeId } });
      setMsg(
        x.added
          ? `${r.name} : éléments reportés sur sa fiche de paie. Cliquez sur « Générer les bulletins » pour les intégrer.`
          : `${r.name} : rien à reporter ce mois-ci.`,
      );
      await qc.invalidateQueries({ queryKey: ["payroll", companyId] });
      await qc.invalidateQueries({ queryKey: ["immo-pay-extras", companyId] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  const rows = q.data ?? [];
  return (
    <section
      aria-label="Commissions, rétrocessions et frais kilométriques"
      className="mb-6 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Commissions, rétrocessions & frais km — {period}</h2>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void downloadContract("salarie")}>
            Exemple de contrat salarié
          </Button>
          <Button size="sm" variant="outline" onClick={() => void downloadContract("independant")}>
            Exemple de contrat indépendant
          </Button>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Salarié : base fixe (fiche salarié) + commission au pourcentage signé au contrat (réglé sur
        la fiche du négociateur), calculée sur les transactions du mois. Indépendant : pas de
        bulletin, il est payé en rétrocession sur facture. Les km du véhicule personnel sont
        remboursés au barème fiscal.
      </p>
      {msg && (
        <p role="status" className="mt-2 rounded bg-muted px-3 py-2 text-sm">
          {msg}
        </p>
      )}
      {q.isPending && (
        <p role="status" className="mt-2 text-sm">
          Calcul…
        </p>
      )}
      {q.error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {errMsg(q.error)}
        </p>
      )}
      {!q.isPending && !rows.length && (
        <p className="mt-3 text-sm text-muted-foreground">
          Aucun collaborateur relié à un négociateur. Dans « Négociateurs », choisissez le « Compte
          collaborateur (fiche salarié) » de chaque négociateur et fixez son pourcentage de
          commission.
        </p>
      )}
      {rows.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-3">Collaborateur</th>
                <th className="pr-3">Statut</th>
                <th className="pr-3 text-right">Commission / rétrocession HT</th>
                <th className="pr-3 text-right">Km du mois</th>
                <th className="pr-3 text-right">Indemnités km</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.employeeId} className="border-t">
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="pr-3">{r.status === "salarie" ? "Salarié" : "Indépendant"}</td>
                  <td className="pr-3 text-right">
                    {eur(r.commissionHt)}{" "}
                    <span className="text-xs text-muted-foreground">({r.deals} op.)</span>
                  </td>
                  <td className="pr-3 text-right">
                    {r.km}
                    {r.ownVehicle ? "" : " (véhicule non perso)"}
                  </td>
                  <td className="pr-3 text-right">
                    {r.ownVehicle ? (r.cv ? eur(r.ikAmount) : "CV manquants") : "—"}
                  </td>
                  <td className="text-right">
                    {r.status === "salarie" ? (
                      <Button
                        size="sm"
                        variant={r.applied ? "outline" : "default"}
                        onClick={() => void go(r)}
                      >
                        {r.applied ? "Recalculer" : "Reporter sur la paie"}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        À régler sur sa facture
                        {r.ikAmount > 0 ? ` + ${eur(r.ikAmount)} de frais km` : ""}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
