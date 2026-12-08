import { OwnerAlerts } from "./OwnerAlerts";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Briefcase, Euro, Target, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { listImmo } from "@/lib/immo.functions";
import {
  ACTIVE_MANDATE_STATUSES,
  PIPELINE_STAGES,
  immoAlerts,
  type ImmoTable,
  type Row,
} from "@/lib/immo";
import { AlertTriangle } from "lucide-react";
import { callStatus } from "@/lib/immo-rental";
import { ImmoFinancePanel } from "./ImmoFinancePanel";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const TABLES: ImmoTable[] = [
  "immo_mandates",
  "immo_opportunities",
  "immo_transactions",
  "immo_appointments",
  "immo_negotiators",
  "immo_diagnostics",
  "immo_properties",
  "immo_leases",
  "immo_rent_calls",
  "immo_inspections",
];

/** Tableau de bord exécutif de l'agence (onglet « Tableau de bord » du classeur Immobilier). */
export function ImmoDashboard({ company }: { company: Company }) {
  const list = useServerFn(listImmo);
  const q = useQuery({
    queryKey: ["immo-dashboard", company.id],
    queryFn: async () =>
      Object.fromEntries(
        await Promise.all(
          TABLES.map(
            async (t) => [t, await list({ data: { table: t, companyId: company.id } })] as const,
          ),
        ),
      ) as Record<ImmoTable, Row[]>,
  });
  const d = q.data;
  const mandates = d?.immo_mandates ?? [],
    opps = d?.immo_opportunities ?? [],
    tx = (d?.immo_transactions ?? []).filter((t) => t.status !== "Annulée");
  const active = mandates.filter((m) => ACTIVE_MANDATE_STATUSES.includes(String(m.status)));
  const open = opps.filter((o) => o.status === "En cours"),
    won = opps.filter((o) => o.status === "Gagné / Conclu").length;
  const feeHt = tx.reduce((s, t) => s + num(t.fee_ht), 0),
    commissions = tx.reduce((s, t) => s + num(t.commission_ht), 0);
  const target = (d?.immo_negotiators ?? []).reduce((s, n) => s + num(n.annual_target), 0);
  const upcoming = (d?.immo_appointments ?? [])
    .filter((a) => new Date(String(a.starts_at)).getTime() >= Date.now() && a.status !== "Annulé")
    .slice(0, 5);
  const stages = PIPELINE_STAGES.map((name, i) => {
    const deals = opps.filter(
      (o) => (o.status === "En cours" || o.status === "Gagné / Conclu") && num(o.stage) === i + 1,
    );
    return {
      id: String(i),
      name,
      n: deals.length,
      fai: deals.reduce((s, o) => s + num(o.value_fai), 0),
      weighted: deals.reduce((s, o) => s + num(o.weighted_fee), 0),
    };
  });
  const alerts = d
    ? immoAlerts({
        mandates: d.immo_mandates,
        opportunities: d.immo_opportunities,
        diagnostics: d.immo_diagnostics,
        transactions: d.immo_transactions,
        negotiators: d.immo_negotiators,
        properties: d.immo_properties,
        leases: d.immo_leases,
        rentCalls: d.immo_rent_calls,
        inspections: d.immo_inspections,
      })
    : [];
  const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const props = (d?.immo_properties ?? []).filter((p) => p.status !== "Sorti du parc"),
    calls = (d?.immo_rent_calls ?? []).filter((c) =>
      String(c.period).startsWith(todayIso.slice(0, 7)),
    ),
    rentLate = (d?.immo_rent_calls ?? []).filter((c) => {
      const l = (d?.immo_leases ?? []).find((x) => x.id === c.lease_id);
      return callStatus(c, l?.payment_day, todayIso) === "En retard";
    });
  const dueM = calls.reduce((s, c) => s + num(c.amount_due), 0),
    paidM = calls.reduce((s, c) => s + num(c.amount_paid), 0);
  const v = (s: string) => (q.isPending ? "…" : q.error ? "—" : s);

  return (
    <>
      <PageHeader
        pole={company.name}
        title="Tableau de bord de l'agence"
        description="Pilotage commercial : honoraires, portefeuille de mandats, pipeline en 5 étapes et commissions."
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/pipeline">Pipeline</Link>
            </Button>
            <Button asChild>
              <Link to="/mandats">Nouveau mandat</Link>
            </Button>
          </>
        }
      />
      <OwnerAlerts companyId={company.id} />
      {q.error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          Les indicateurs n'ont pas pu être chargés.{" "}
          <Button variant="link" onClick={() => q.refetch()}>
            Réessayer
          </Button>
        </p>
      )}
      <KpiGrid>
        <Kpi
          label="CA honoraires HT"
          value={v(eur(feeHt))}
          icon={Euro}
          tone="success"
          hint={
            target
              ? `Objectif ${eur(target)} · ${Math.round((feeHt / target) * 100)} %`
              : "Objectifs à saisir dans Performance négociateurs"
          }
        />
        <Kpi
          label="Stock portefeuille FAI"
          value={v(eur(active.reduce((s, m) => s + num(m.price_fai), 0)))}
          icon={Briefcase}
          hint={`${active.length} mandat(s) actif(s), dont ${active.filter((m) => String(m.mandate_type).includes("Exclusif")).length} exclusif(s)`}
        />
        <Kpi
          label="CA pondéré du pipeline"
          value={v(eur(open.reduce((s, o) => s + num(o.weighted_fee), 0)))}
          icon={Target}
          tone="info"
          {...(opps.length
            ? { hint: `Taux de conversion ${Math.round((won / opps.length) * 100)} %` }
            : {})}
        />
        <Kpi
          label="Commissions négociateurs HT"
          value={v(eur(commissions))}
          icon={Users}
          hint={`Part nette agence ${eur(feeHt - commissions)}`}
        />
      </KpiGrid>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Cadencement du pipeline en 5 étapes">
          <DataTable
            plain
            rows={stages}
            cols={[
              { key: "e", label: "Étape", render: (r) => r.name },
              { key: "n", label: "Affaires", align: "right", render: (r) => String(r.n) },
              { key: "f", label: "Volume FAI", align: "right", render: (r) => eur(r.fai) },
              {
                key: "w",
                label: "CA pondéré",
                align: "right",
                render: (r) => <strong>{eur(r.weighted)}</strong>,
              },
            ]}
          />
        </Panel>
        <Panel title="Prochains rendez-vous">
          {upcoming.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              Aucun rendez-vous à venir.{" "}
              <Link to="/agenda" className="underline">
                Planifier une visite
              </Link>
            </p>
          ) : (
            <DataTable
              plain
              rows={upcoming}
              cols={[
                {
                  key: "d",
                  label: "Date",
                  render: (r) =>
                    new Date(String(r.starts_at)).toLocaleString("fr-FR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }),
                },
                { key: "k", label: "Rendez-vous", render: (r) => String(r.kind) },
                { key: "p", label: "Parties", render: (r) => String(r.parties || "—") },
                {
                  key: "s",
                  label: "Statut",
                  render: (r) => <Status tone="info">{String(r.status)}</Status>,
                },
              ]}
            />
          )}
        </Panel>
      </div>
      {props.length > 0 && (
        <Panel title="Location & gestion locative" className="mt-6">
          <div className="p-4">
            <KpiGrid>
              <Kpi label="Biens gérés" value={v(String(props.length))} tone="info" />
              <Kpi
                label="Taux d'occupation"
                value={v(
                  `${Math.round((props.filter((p) => p.status === "Loué").length / props.length) * 100)} %`,
                )}
              />
              <Kpi
                label="Loyers encaissés / appelés (mois)"
                value={v(`${eur(paidM)} / ${eur(dueM)}`)}
                tone="success"
              />
              <Kpi
                label="Impayés"
                value={v(
                  eur(rentLate.reduce((s, c) => s + num(c.amount_due) - num(c.amount_paid), 0)),
                )}
                tone={rentLate.length ? "danger" : "success"}
              />
            </KpiGrid>
            <div className="mt-3 flex gap-3 text-sm">
              <Link to="/loyers" className="underline">
                Loyers & quittances
              </Link>
              <Link to="/reversements" className="underline">
                Comptes rendus de gestion
              </Link>
            </div>
          </div>
        </Panel>
      )}
      <ImmoFinancePanel company={company} />
      <Panel title={`Alertes à traiter (${alerts.length})`} className="mt-6">
        {alerts.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Aucune alerte : mandats, acquéreurs, diagnostics et actes sont à jour.
          </p>
        ) : (
          <ul className="divide-y">
            {alerts.slice(0, 12).map((a) => (
              <li key={a.id} className="flex items-start gap-3 p-3 text-sm">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${a.level === "danger" ? "text-destructive" : "text-amber-600"}`}
                />
                <span className="flex-1">
                  <strong>{a.title}</strong>
                  <br />
                  <span className="text-muted-foreground">{a.detail}</span>
                </span>
                <Link to={a.url} className="text-xs underline">
                  Ouvrir
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Affaires phares du portefeuille" className="mt-6">
        {active.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Aucun mandat actif.{" "}
            <Link to="/mandats" className="underline">
              Ajouter un mandat
            </Link>
          </p>
        ) : (
          <DataTable
            rows={[...active].sort((a, b) => num(b.price_fai) - num(a.price_fai))}
            cols={[
              {
                key: "r",
                label: "Mandat",
                render: (r) => <span className="font-medium">{String(r.ref)}</span>,
              },
              {
                key: "b",
                label: "Bien & ville",
                render: (r) => [r.property_type, r.city].filter(Boolean).join(" · ") || "—",
              },
              { key: "t", label: "Type", render: (r) => String(r.mandate_type) },
              {
                key: "n",
                label: "Net vendeur",
                align: "right",
                render: (r) => eur(num(r.net_price)),
              },
              {
                key: "h",
                label: "Honoraires TTC",
                align: "right",
                render: (r) => eur(num(r.fee_ttc)),
              },
              {
                key: "f",
                label: "Prix FAI",
                align: "right",
                render: (r) => <strong>{eur(num(r.price_fai))}</strong>,
              },
              {
                key: "s",
                label: "Statut",
                render: (r) => <Status tone="info">{String(r.status)}</Status>,
              },
            ]}
          />
        )}
      </Panel>
    </>
  );
}
