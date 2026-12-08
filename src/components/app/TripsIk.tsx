import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { getTripIk } from "@/lib/immo-pay.functions";
import { eur } from "@/lib/fmt";
import { Kpi, KpiGrid, Panel, Status } from "./ui";

const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/** Page Trajets, partie haute : bilan du mois et frais kilométriques à rembourser, par salarié. */
export function TripsIk({ companyId }: { companyId: string }) {
  const read = useServerFn(getTripIk);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7)),
    [help, setHelp] = useState(false);
  const q = useQuery({
    queryKey: ["trip-ik", companyId, period],
    queryFn: () => read({ data: { companyId, period } }),
  });
  const rows = q.data ?? [];
  const totalIk = rows.reduce((s, r) => s + r.ikMonth, 0),
    totalKm = rows.reduce((s, r) => s + r.kmMonth, 0),
    missing = rows.filter((r) => r.linked && r.ownVehicle && !r.cv).length;
  return (
    <section aria-label="Bilan du mois et frais kilométriques" className="mb-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          Mois
          <input
            type="month"
            className="native-select"
            value={period}
            onChange={(e) => e.target.value && setPeriod(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="text-xs underline"
          onClick={() => setHelp(!help)}
          aria-expanded={help}
        >
          {help ? "Masquer" : "Comment sont calculés les remboursements ?"}
        </button>
      </div>
      {help && (
        <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
          Un salarié (salarié ou indépendant) qui utilise son véhicule personnel pour ses
          visites et estimations est remboursé de ses kilomètres au barème fiscal, selon la
          puissance du véhicule. Indiquez le véhicule dans sa fiche (
          <Link to="/salaries" className="underline">
            Salariés / Agents
          </Link>
          , rubrique « Véhicule personnel »). Le salarié est remboursé par la paie (« Reporter sur
          la paie » dans{" "}
          <Link to="/paie" className="underline">
            Paie
          </Link>
          ), l'agent indépendant sur sa facture ou une note de frais.
        </p>
      )}
      <KpiGrid>
        <Kpi label="Km du mois" value={fr(totalKm)} />
        <Kpi label="À rembourser ce mois-ci" value={eur(totalIk)} tone="info" />
        <Kpi
          label="Salariés avec véhicule perso"
          value={String(rows.filter((r) => r.ownVehicle).length)}
        />
        <Kpi
          label="Fiches à compléter"
          value={String(missing + rows.filter((r) => !r.linked).length)}
          tone={missing || rows.some((r) => !r.linked) ? "warning" : "success"}
        />
      </KpiGrid>
      <Panel title="Remboursement des frais kilométriques">
        {q.isPending && (
          <p role="status" className="p-4 text-sm">
            Calcul…
          </p>
        )}
        {q.error && (
          <p role="alert" className="p-4 text-sm text-destructive">
            Calcul indisponible.
          </p>
        )}
        {!q.isPending && !rows.length && (
          <p className="p-4 text-sm text-muted-foreground">Aucun salarié.</p>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="p-3">Salarié</th>
                  <th className="p-3">Véhicule personnel</th>
                  <th className="p-3 text-right">Km du mois</th>
                  <th className="p-3 text-right">À rembourser</th>
                  <th className="p-3 text-right">Cumul année (km / €)</th>
                  <th className="p-3">Mode de paiement</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.negotiatorId} className="border-b last:border-0">
                    <td className="p-3 font-medium">{r.name}</td>
                    <td className="p-3">
                      {!r.linked ? (
                        <Status tone="warning">Fiche non reliée</Status>
                      ) : r.ownVehicle ? (
                        r.cv ? (
                          `${r.cv} CV`
                        ) : (
                          <Status tone="warning">CV à renseigner</Status>
                        )
                      ) : (
                        "Non"
                      )}
                    </td>
                    <td className="p-3 text-right">{fr(r.kmMonth)}</td>
                    <td className="p-3 text-right font-semibold">
                      {r.ownVehicle && r.cv ? eur(r.ikMonth) : "—"}
                    </td>
                    <td className="p-3 text-right">
                      {fr(r.kmYear)} km{r.ownVehicle && r.cv ? ` · ${eur(r.ikYear)}` : ""}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {r.status === "salarie"
                        ? "Via la paie"
                        : r.status === "independant"
                          ? "Sur facture / note de frais"
                          : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <h2 className="pt-2 text-sm font-semibold">Trajets déclarés par les salariés</h2>
    </section>
  );
}
