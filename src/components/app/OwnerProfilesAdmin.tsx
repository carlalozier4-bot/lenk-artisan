import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DataTable, Panel } from "./ui";
import {
  getAdminAlerts,
  getAdminOwnerProfiles,
  getOwnerAccessLog,
} from "@/lib/admin-owner-profiles.functions";
import { eur } from "@/lib/fmt";

const STATUS: Record<string, string> = {
  paid: "Payée",
  open: "Envoyée, pas encore payée",
  uncollectible: "Irrécouvrable",
  void: "Annulée",
  draft: "Brouillon",
  inconnu: "Inconnu",
};

const ACTION: Record<string, string> = {
  invitation: "Invitation envoyée",
  invitation_vendeur: "Invitation vendeur",
  invitation_bailleur: "Invitation bailleur",
  invitation_acquereur: "Invitation acquéreur",
  compte_cree: "Compte créé",
  paiement_manuel: "Paiement confirmé à la main",
  paiement_stripe: "Paiement par carte",
  coupure: "Accès coupé",
  reactivation: "Accès réactivé",
  suspension: "Agence suspendue (impayé)",
  suspension_levee: "Suspension levée",
};

/** Administration : profils propriétaires par agence, mode de paiement (carte = ta part prélevée ; manuel = facturé le mois suivant) et état de la dernière facture. */
export function OwnerProfilesAdmin() {
  const read = useServerFn(getAdminOwnerProfiles),
    readAlerts = useServerFn(getAdminAlerts),
    readLog = useServerFn(getOwnerAccessLog);
  const q = useQuery({ queryKey: ["admin-owner-profiles"], queryFn: () => read(), retry: false });
  const alertsQ = useQuery({
    queryKey: ["admin-alerts"],
    queryFn: () => readAlerts(),
    retry: false,
  });
  const logQ = useQuery({ queryKey: ["admin-access-log"], queryFn: () => readLog(), retry: false });
  const rows = q.data ?? [];
  const late = (d: number | null, s: string | null) =>
    s === "open" && d !== null && d * 1000 < Date.now();
  return (
    <div className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">
        Espace propriétaire : profils et factures par agence
      </h2>
      {(alertsQ.data?.alerts.length ?? 0) > 0 && (
        <div
          role="alert"
          className="mb-4 space-y-1 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm"
        >
          <p className="font-semibold text-destructive">
            Alertes : {alertsQ.data?.alerts.length} à traiter
          </p>
          <ul className="list-disc pl-5">
            {alertsQ.data?.alerts.map((a) => (
              <li key={a.id}>
                {a.message}{" "}
                <span className="text-xs text-muted-foreground">
                  ({new Date(a.created_at).toLocaleDateString("fr-FR")})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {q.error && (
        <p role="alert" className="mb-3 text-destructive">
          Données indisponibles.
        </p>
      )}
      <Panel
        title="Par agence"
        subtitle="Carte : ta part est prélevée au paiement. Manuel : l'agence a confirmé l'encaissement, facturé chaque 1er du mois. À régler : accès créé mais pas encore payé."
      >
        {rows.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Aucun profil propriétaire pour l'instant.
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[
              { key: "n", label: "Agence", render: (r) => r.name },
              {
                key: "o",
                label: "Paiement en ligne",
                render: (r) => (r.onlinePayment ? "Actif" : "Non relié"),
              },
              {
                key: "s",
                label: "Payés par carte",
                align: "right",
                render: (r) => String(r.stripe),
              },
              {
                key: "m",
                label: "Confirmés à la main",
                align: "right",
                render: (r) => String(r.manuel),
              },
              { key: "a", label: "À régler", align: "right", render: (r) => String(r.attente) },
              {
                key: "c",
                label: "À facturer / mois",
                align: "right",
                render: (r) => eur(r.monthlyCostCents / 100),
              },
              {
                key: "f",
                label: "Dernière facture",
                render: (r) =>
                  !r.lastRun ? (
                    "-"
                  ) : (
                    <span
                      className={
                        late(r.lastRun.dueDate, r.lastRun.status)
                          ? "font-semibold text-destructive"
                          : ""
                      }
                    >
                      {r.lastRun.period.slice(0, 7)} · {eur(r.lastRun.amountCents / 100)} ·{" "}
                      {STATUS[r.lastRun.status ?? "inconnu"] ?? r.lastRun.status}
                      {late(r.lastRun.dueDate, r.lastRun.status) ? " (en retard)" : ""}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Panel>
      <div className="mt-6">
        <Panel
          title="Journal des accès propriétaires"
          subtitle="Invitations, créations de compte, paiements, coupures, réactivations et suspensions : les 200 dernières lignes, pour retrouver un abus."
        >
          {(logQ.data ?? []).length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Aucun événement pour l'instant.</p>
          ) : (
            <DataTable
              rows={logQ.data ?? []}
              cols={[
                {
                  key: "d",
                  label: "Date",
                  render: (r) => new Date(r.created_at).toLocaleString("fr-FR"),
                },
                { key: "a", label: "Agence", render: (r) => r.agency },
                { key: "p", label: "Propriétaire", render: (r) => r.owner_name ?? "—" },
                { key: "x", label: "Action", render: (r) => ACTION[r.action] ?? r.action },
              ]}
            />
          )}
        </Panel>
      </div>
    </div>
  );
}
