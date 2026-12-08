import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Pencil } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import { employeeAlerts } from "@/lib/employee";
import type { Company, BusinessRow } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel, DataTable, Kpi, KpiGrid, Status } from "./ui";
import { fdate } from "@/lib/fmt";
import { EmployeeSheet } from "./EmployeeSheet";

const str = (r: BusinessRow | undefined, k: string) =>
  r && r[k] !== null && r[k] !== undefined ? String(r[k]) : "";
const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Dossiers RH des salariés : réservé au dirigeant. */
export function EmployeeFiles({ company }: { company: Company }) {
  const list = useServerFn(listBusiness);
  const employees = useQuery({
    queryKey: ["business", company.id, "employees"],
    queryFn: () => list({ data: { companyId: company.id, table: "employees" } }),
  });
  const [editing, setEditing] = useState<BusinessRow | null>(null),
    [open, setOpen] = useState(false),
    [filter, setFilter] = useState<"actif" | "parti">("actif"),
    [kind, setKind] = useState<"salarie" | "independant">("salarie");
  const today = todayParis();
  const all = employees.data ?? [];
  const rows = all.filter(
    (r) => (str(r, "worker_status") === "independant" ? "independant" : "salarie") === kind,
  );
  const active = rows.filter((r) => str(r, "employment_status") !== "parti");
  const alerts = useMemo(
    () =>
      active.flatMap((r) => employeeAlerts(r as never, today).map((a) => ({ ...a, name: r.name }))),
    [active, today],
  );
  const shown = rows.filter((r) =>
    filter === "actif"
      ? str(r, "employment_status") !== "parti"
      : str(r, "employment_status") === "parti",
  );

  function openForm(row: BusinessRow | null) {
    setEditing(row);
    setOpen(true);
  }

  return (
    <>
      <PageHeader
        pole={company.name}
        title={
          kind === "salarie" ? "Salariés — dossiers RH" : "Agents — collaborateurs indépendants"
        }
        description={
          kind === "salarie"
            ? "Une fiche par salarié : identité, contrat de travail, rémunération. Seul le dirigeant y a accès."
            : "Agents commerciaux indépendants (microentreprise) : fiche, SIRET, contrat d’agent commercial, rétrocession sur facture. Pas de bulletin de paie."
        }
        actions={
          <Button onClick={() => openForm(null)}>
            <Plus />
            {kind === "salarie" ? "Nouveau salarié" : "Nouvel agent"}
          </Button>
        }
      />
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {(
          [
            ["salarie", "Salariés"],
            ["independant", "Agents (indépendants)"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => setKind(k)}
            className={`border-b-2 px-3 py-2 text-sm font-medium ${kind === k ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
          >
            {l} (
            {
              all.filter(
                (r) =>
                  (str(r, "worker_status") === "independant" ? "independant" : "salarie") === k,
              ).length
            }
            )
          </button>
        ))}
      </div>
      <KpiGrid>
        <Kpi
          label={kind === "salarie" ? "Salariés en poste" : "Agents en activité"}
          value={String(active.length)}
        />
        <Kpi
          label="CDI"
          value={String(active.filter((r) => str(r, "contract_type") === "CDI").length)}
        />
        <Kpi
          label="CDD / intérim / alternance"
          value={String(
            active.filter((r) =>
              ["CDD", "Intérim", "Apprentissage", "Professionnalisation"].includes(
                str(r, "contract_type"),
              ),
            ).length,
          )}
        />
        <Kpi
          label="Échéances à surveiller"
          value={String(alerts.length)}
          tone={alerts.length ? "warning" : "success"}
        />
      </KpiGrid>
      {alerts.length > 0 && (
        <Panel title="Échéances à surveiller">
          <ul className="divide-y text-sm">
            {alerts.map((a, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-4 py-2">
                <span>
                  <strong>{a.name}</strong> · {a.label}
                </span>
                <Status tone={a.overdue ? "danger" : "warning"}>{fdate(a.date)}</Status>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="mb-3 mt-5 flex gap-2">
        <Button
          size="sm"
          variant={filter === "actif" ? "default" : "outline"}
          onClick={() => setFilter("actif")}
        >
          En poste ({active.length})
        </Button>
        <Button
          size="sm"
          variant={filter === "parti" ? "default" : "outline"}
          onClick={() => setFilter("parti")}
        >
          Partis ({rows.length - active.length})
        </Button>
      </div>
      <Panel title={filter === "actif" ? "Salariés en poste" : "Anciens salariés"}>
        {employees.error ? (
          <p role="alert" className="p-4">
            Chargement impossible.
          </p>
        ) : (
          <DataTable
            rows={shown}
            onRowClick={(r) => openForm(r)}
            cols={[
              {
                key: "n",
                label: "Salarié",
                render: (r) => <span className="font-medium">{r.name}</span>,
              },
              { key: "j", label: "Poste", render: (r) => str(r, "job_title") || "—" },
              { key: "c", label: "Contrat", render: (r) => str(r, "contract_type") || "—" },
              {
                key: "h",
                label: "Embauche",
                render: (r) => (str(r, "hire_date") ? fdate(str(r, "hire_date")) : "—"),
              },
              {
                key: "s",
                label: kind === "independant" ? "SIRET microentreprise" : "Statut",
                render: (r) =>
                  kind === "independant" ? str(r, "micro_siret") || "à renseigner" : "Salarié",
              },
              { key: "t", label: "Téléphone", render: (r) => str(r, "phone") || "—" },
              {
                key: "a",
                label: "Accès espace salarié",
                render: (r) =>
                  r["user_id"] ? (
                    <Status tone="success">Actif</Status>
                  ) : (
                    <span className="text-muted-foreground">Non</span>
                  ),
              },
              {
                key: "e",
                label: "",
                render: (r) => (
                  <Button size="sm" variant="outline" onClick={() => openForm(r)}>
                    <Pencil />
                    Ouvrir la fiche
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Panel>
      <p className="mt-4 text-xs text-muted-foreground">
        Données personnelles (RGPD) : n’en collectez que le nécessaire, informez vos salariés et
        conservez ces informations pendant la durée légale. Le numéro de sécurité sociale n’est
        jamais visible par le salarié ni par les autres comptes.
      </p>

      {open && (
        <EmployeeSheet
          key={editing?.id ?? "new"}
          company={company}
          employee={editing}
          defaultWorker={kind}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
