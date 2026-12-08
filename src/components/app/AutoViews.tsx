import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CarFront, Gauge, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { useAutoRefs, aday } from "./AutoModule";
import { getAutoSettings, saveAutoSettings } from "@/lib/auto.functions";
import {
  DEFAULT_AUTO_SETTINGS,
  VEHICLE_STATUSES,
  autoStats,
  complianceAlerts,
  daysInStock,
  vatOnMargin,
  type AutoRow,
  type AutoSettings,
} from "@/lib/auto";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const pct = (v: number) => `${(v * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

export function useAutoSettings(companyId: string) {
  const read = useServerFn(getAutoSettings);
  return useQuery({
    queryKey: ["auto-settings", companyId],
    queryFn: () => read({ data: { companyId } }),
  });
}

function useAutoData(company: Company) {
  const refs = useAutoRefs(company.id, ["auto_vehicles", "auto_sales", "auto_siv"]);
  const settings = useAutoSettings(company.id);
  const base = settings.data ?? DEFAULT_AUTO_SETTINGS;
  // La TVA sur la marge suit le statut : jamais en franchise de TVA.
  const s = { ...base, vat_on_margin: company.tva_regime !== "franchise" && base.vat_on_margin };
  const vehicles = refs.data?.auto_vehicles ?? [];
  const sales = refs.data?.auto_sales ?? [];
  const siv = refs.data?.auto_siv ?? [];
  return {
    loading: refs.isPending || settings.isPending,
    error: refs.error,
    vehicles,
    sales,
    siv,
    s,
  };
}

/** Tableau de bord de pilotage (onglet « Tableau de Bord » du classeur). */
export function AutoDashboard({ company }: { company: Company }) {
  const { loading, error, vehicles, sales, siv, s } = useAutoData(company);
  if (loading) return <p role="status">Chargement du tableau de bord…</p>;
  if (error) return <p role="alert">Le tableau de bord n'a pas pu être chargé.</p>;
  return (
    <AutoDashboardView
      vehicles={vehicles}
      sales={sales}
      siv={siv}
      s={s}
      micro={String(company.tax_regime ?? "").startsWith("micro")}
    />
  );
}

export function AutoDashboardView({
  vehicles,
  sales,
  siv,
  s,
  micro,
  demo,
}: {
  vehicles: AutoRow[];
  sales: AutoRow[];
  siv: AutoRow[];
  s: AutoSettings;
  micro: boolean;
  demo?: boolean;
}) {
  const st = autoStats(vehicles, sales, s);
  const alerts = complianceAlerts(vehicles, siv, sales, s);
  const byMake = Object.entries(
    vehicles.reduce<Record<string, number>>(
      (m, v) => ((m[String(v.make || "Autre")] = (m[String(v.make || "Autre")] ?? 0) + 1), m),
      {},
    ),
  ).sort((a, b) => b[1] - a[1]);
  const plafond = 203100;
  return (
    <>
      <PageHeader
        pole="Pilotage & Finances"
        title={demo ? "Tableau de bord du négoce · démonstration" : "Tableau de bord du négoce"}
        description={
          demo
            ? "Données fictives reprises du classeur LENK OS Négoce Automobile & VO : tout est calculé comme dans votre futur espace."
            : "Ventes, marges, stock immobilisé et charges, calculés en direct depuis le livre de police, l'atelier et les ventes."
        }
        actions={
          demo ? undefined : (
            <Button asChild>
              <Link to="/livre-police">
                <CarFront /> Livre de police
              </Link>
            </Button>
          )
        }
      />
      {vehicles.length === 0 && (
        <p className="mb-4 rounded-md bg-info-soft p-3 text-sm">
          Commencez par entrer votre premier véhicule dans le{" "}
          <Link to="/livre-police" className="underline">
            livre de police
          </Link>
          , puis ses frais dans{" "}
          <Link to="/atelier" className="underline">
            l'atelier
          </Link>
          .
        </p>
      )}
      <KpiGrid>
        <Kpi
          label="Chiffre d'affaires encaissé"
          value={eur(st.revenue)}
          hint={`dont ${eur(st.sivFees)} de frais SIV`}
        />
        <Kpi
          label="Marge nette commerciale"
          value={eur(st.netMargin)}
          tone="success"
          hint={`${pct(st.netMarginRate)} des ventes`}
        />
        <Kpi label="Marge nette moyenne / véhicule" value={eur(st.avgNetMargin)} />
        <Kpi label="Valeur du stock immobilisé" value={eur(st.stockValue)} tone="warning" />
      </KpiGrid>
      <KpiGrid>
        <Kpi label="En stock disponible" value={String(st.inStock)} icon={CarFront} />
        <Kpi label="En préparation atelier" value={String(st.preparing)} icon={Wrench} />
        <Kpi label="Réservés (acompte)" value={String(st.reserved)} tone="warning" />
        <Kpi
          label="Délai moyen de vente"
          value={st.avgDaysToSell === null ? "—" : `${st.avgDaysToSell} j`}
          icon={Gauge}
          hint={`objectif ${s.rotation_target_days} j`}
          {...(st.avgDaysToSell !== null && st.avgDaysToSell > s.rotation_target_days
            ? { tone: "warning" as const }
            : {})}
        />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Charges & résultat"
          subtitle={s.vat_on_margin ? "TVA sur la marge (art. 297 A CGI)" : "Sans TVA sur la marge"}
        >
          <dl className="divide-y text-sm">
            {[
              ["Marge brute (prix de vente − prix d'achat)", eur(st.grossMargin)],
              ["Frais d'atelier & remise en état", eur(st.workshopCosts)],
              ["Marge nette commerciale", eur(st.netMargin)],
              [
                `TVA sur la marge (marge ÷ 1,2 × 20 %)`,
                s.vat_on_margin ? eur(st.vatOnMargin) : "Non applicable",
              ],
              [`Cotisations Urssaf (${pct(s.urssaf_rate)} du CA)`, eur(st.urssaf)],
              [`Formation professionnelle (${pct(s.cfp_rate)} du CA)`, eur(st.cfp)],
              ["Bénéfice net d'exploitation", eur(st.netProfit)],
            ].map(([k, v], i, a) => (
              <div
                key={k}
                className={`flex justify-between gap-3 px-4 py-2 ${i === a.length - 1 ? "font-semibold" : ""}`}
              >
                <dt>{k}</dt>
                <dd className="tabular">{v}</dd>
              </div>
            ))}
            {micro && (
              <div className="flex justify-between gap-3 px-4 py-2 text-muted-foreground">
                <dt>Plafond micro-entreprise vente 2026 ({eur(plafond)})</dt>
                <dd className="tabular">{pct(st.revenue / plafond)} atteint</dd>
              </div>
            )}
          </dl>
        </Panel>
        <Panel
          title="Contrôle & conformité"
          subtitle={
            alerts.length ? `${alerts.length} point(s) à traiter` : "Aucune anomalie détectée"
          }
          actions={
            demo ? undefined : (
              <Button size="sm" variant="outline" asChild>
                <Link to="/conformite">Voir tout</Link>
              </Button>
            )
          }
        >
          {alerts.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              Livre de police, démarches SIV, contrôle technique et espèces : rien à signaler.
            </p>
          ) : (
            <ul className="divide-y text-sm">
              {alerts.slice(0, 6).map((a, i) => (
                <li key={i} className="flex items-start gap-2 px-4 py-2">
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${a.level === "danger" ? "text-destructive" : "text-warning"}`}
                  />
                  <span>
                    <span className="font-mono text-xs">{a.ref}</span> — {a.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Répartition du stock par statut">
          <ul className="divide-y text-sm">
            {VEHICLE_STATUSES.map((k) => (
              <li key={k} className="flex justify-between px-4 py-2">
                <span>{k}</span>
                <strong className="tabular">{vehicles.filter((v) => v.status === k).length}</strong>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Répartition par marque">
          {byMake.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Aucun véhicule.</p>
          ) : (
            <ul className="divide-y text-sm">
              {byMake.map(([k, c]) => (
                <li key={k} className="flex justify-between px-4 py-2">
                  <span>{k}</span>
                  <strong className="tabular">{c}</strong>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

/** Contrôle & conformité : toutes les alertes réglementaires. */
export function AutoCompliance({ company }: { company: Company }) {
  const { loading, vehicles, sales, siv, s } = useAutoData(company);
  if (loading) return <p role="status">Chargement…</p>;
  const alerts = complianceAlerts(vehicles, siv, sales, s);
  return (
    <>
      <PageHeader
        pole="Démarches & Conformité"
        title="Contrôle & conformité"
        description="Vérifié sur vos données réelles : identité des vendeurs au livre de police, VIN, déclarations d'achat sous 15 jours, contrôle technique de moins de 6 mois, prix affiché, plafond d'espèces, stock immobilisé."
      />
      <KpiGrid>
        <Kpi
          label="Points bloquants"
          value={String(alerts.filter((a) => a.level === "danger").length)}
          tone="danger"
        />
        <Kpi
          label="Points d'attention"
          value={String(alerts.filter((a) => a.level === "warning").length)}
          tone="warning"
        />
        <Kpi label="Véhicules contrôlés" value={String(vehicles.length)} />
      </KpiGrid>
      <Panel title={alerts.length ? `${alerts.length} point(s)` : "Tout est en ordre"}>
        {alerts.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucune anomalie détectée sur vos véhicules, démarches et ventes.
          </p>
        ) : (
          <DataTable
            rows={alerts.map((a, i) => ({ ...a, id: String(i) }))}
            cols={[
              {
                key: "level",
                label: "Niveau",
                render: (a) => (
                  <Status tone={a.level === "danger" ? "danger" : "warning"}>
                    {a.level === "danger" ? "Bloquant" : "Attention"}
                  </Status>
                ),
              },
              {
                key: "ref",
                label: "Référence",
                render: (a) => <span className="font-mono text-xs">{a.ref}</span>,
              },
              { key: "message", label: "Constat", render: (a) => a.message },
            ]}
          />
        )}
      </Panel>
      <Panel title="Rappels réglementaires" className="mt-4">
        <ul className="list-disc space-y-1 p-4 pl-8 text-sm">
          <li>
            Déclaration préalable en préfecture (Cerfa 11733*02) avant le démarrage : récépissé à
            indiquer dans vos réglages.
          </li>
          <li>
            Livre de police tenu au jour le jour, sans blanc ni rature, conservé 10 ans (art. 321-7
            Code pénal).
          </li>
          <li>
            Déclaration d'achat dans le SIV sous 15 jours suivant l'achat (art. R. 322-4 Code de la
            route).
          </li>
          <li>
            Contrôle technique de moins de 6 mois à la vente pour un véhicule de plus de 4 ans ;
            prix TTC affiché.
          </li>
          <li>Mention sur facture : « {s.legal_mention} ».</li>
          <li>Espèces plafonnées à {eur(s.cash_limit)} pour un particulier résident.</li>
        </ul>
      </Panel>
    </>
  );
}

/** Statistiques des ventes VO (onglet « Statistiques Ventes VO » du classeur), calculées depuis le livre de police. */
export function AutoSalesStats({ company }: { company: Company }) {
  const { loading, vehicles, s } = useAutoData(company);
  if (loading) return <p role="status">Chargement…</p>;
  const done = vehicles
    .filter((v) => v.status === "Vendu / Livré" || v.status === "Réservé (Acompte)")
    .filter((v) => v.sale_price !== null);
  const totalSale = done.reduce((t, v) => t + num(v.sale_price), 0);
  const totalNet = done.reduce((t, v) => t + num(v.net_margin), 0);
  const byEnergy = Object.entries(
    done.reduce<Record<string, { n: number; m: number }>>((m, v) => {
      const k = String(v.energy || "Non renseignée");
      m[k] = { n: (m[k]?.n ?? 0) + 1, m: (m[k]?.m ?? 0) + num(v.net_margin) };
      return m;
    }, {}),
  );
  return (
    <>
      <PageHeader
        pole="Pilotage & Finances"
        title="Statistiques des ventes VO"
        description="Prix d'achat, prix de vente, marge nette et taux de marge par véhicule vendu ou réservé : calculés depuis le livre de police, jamais saisis."
      />
      <KpiGrid>
        <Kpi label="Véhicules vendus ou réservés" value={String(done.length)} />
        <Kpi label="Total des ventes" value={eur(totalSale)} />
        <Kpi label="Marge nette totale" value={eur(totalNet)} tone="success" />
        <Kpi label="Taux de marge moyen" value={totalSale ? pct(totalNet / totalSale) : "—"} />
      </KpiGrid>
      <Panel title="Par véhicule">
        {done.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucune vente pour l'instant.
          </p>
        ) : (
          <DataTable<AutoRow>
            rows={done}
            cols={[
              {
                key: "ref",
                label: "N° police",
                render: (v) => <span className="font-mono text-xs">{String(v.ref)}</span>,
              },
              {
                key: "car",
                label: "Véhicule",
                render: (v) =>
                  `${[v.make, v.model, v.version].filter(Boolean).join(" ")}${v.status === "Réservé (Acompte)" ? " (réservé)" : ""}`,
              },
              { key: "energy", label: "Énergie", render: (v) => String(v.energy || "—") },
              { key: "sale", label: "Vendu le", render: (v) => aday(v.sale_date) },
              {
                key: "days",
                label: "Rotation",
                align: "right",
                render: (v) => `${daysInStock(v.entry_date, v.sale_date)} j`,
              },
              {
                key: "buy",
                label: "Achat",
                align: "right",
                render: (v) => eur(num(v.purchase_price)),
              },
              {
                key: "price",
                label: "Vente",
                align: "right",
                render: (v) => eur(num(v.sale_price)),
              },
              {
                key: "net",
                label: "Marge nette",
                align: "right",
                render: (v) => <strong>{eur(num(v.net_margin))}</strong>,
              },
              {
                key: "rate",
                label: "Taux",
                align: "right",
                render: (v) =>
                  num(v.sale_price) ? pct(num(v.net_margin) / num(v.sale_price)) : "—",
              },
              ...(s.vat_on_margin
                ? [
                    {
                      key: "vat",
                      label: "TVA / marge",
                      align: "right" as const,
                      render: (v: AutoRow) => eur(vatOnMargin(num(v.gross_margin))),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </Panel>
      {byEnergy.length > 0 && (
        <Panel title="Par énergie" className="mt-4">
          <ul className="divide-y text-sm">
            {byEnergy.map(([k, x]) => (
              <li key={k} className="flex justify-between px-4 py-2">
                <span>{k}</span>
                <span className="tabular">
                  {x.n} vente(s) · marge moyenne {eur(x.m / x.n)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** Réglages du négoce (dans Paramètres). */
export function AutoSettingsPanel({ company }: { company: Company }) {
  const settings = useAutoSettings(company.id);
  const save = useServerFn(saveAutoSettings);
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const s = settings.data;
  if (!s)
    return (
      <Panel title="Négoce automobile">
        <p className="p-4 text-sm" role="status">
          Chargement…
        </p>
      </Panel>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => Number(String(f.get(k) ?? "0").replace(",", ".")) || 0;
    const values: AutoSettings = {
      ...(s as AutoSettings),
      trade_name: String(f.get("trade_name") ?? ""),
      police_receipt: String(f.get("police_receipt") ?? ""),
      showroom_address: String(f.get("showroom_address") ?? ""),
      siv_fee: n("siv_fee"),
      vat_on_margin: f.get("vat_on_margin") === "on",
      urssaf_rate: n("urssaf_rate") / 100,
      cfp_rate: n("cfp_rate") / 100,
      stock_alert_days: Math.max(1, Math.trunc(n("stock_alert_days"))),
      rotation_target_days: Math.max(1, Math.trunc(n("rotation_target_days"))),
      cash_limit: n("cash_limit"),
      quote_validity_days: Math.max(1, Math.trunc(n("quote_validity_days"))),
      legal_mention: String(f.get("legal_mention") ?? ""),
    };
    setBusy(true);
    setMsg("");
    try {
      await save({ data: { companyId: company.id, ...values } });
      await qc.invalidateQueries({ queryKey: ["auto-settings", company.id] });
      setMsg("Réglages enregistrés.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  const field = (
    name: string,
    label: string,
    value: string | number,
    props: Record<string, unknown> = {},
    hint?: string,
  ) => (
    <div>
      <Label htmlFor={`as-${name}`}>{label}</Label>
      <Input id={`as-${name}`} name={name} defaultValue={value} className="mt-1" {...props} />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const r100 = (v: number) => Math.round(v * 10000) / 100;
  return (
    <Panel
      title="Négoce automobile"
      subtitle="Enseigne, récépissé de préfecture, forfait carte grise, TVA sur marge, taux et alertes"
    >
      <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2">
        {field("trade_name", "Nom commercial (enseigne)", s.trade_name || company.name)}
        {field(
          "police_receipt",
          "N° de récépissé de préfecture",
          s.police_receipt,
          {},
          "Déclaration revendeur d'objets mobiliers (Cerfa 11733*02)",
        )}
        {field("showroom_address", "Adresse du showroom / parc", s.showroom_address)}
        {field("siv_fee", "Forfait démarche carte grise facturé (€)", s.siv_fee, {
          type: "number",
          step: "0.01",
          min: 0,
        })}
        {field(
          "urssaf_rate",
          "Taux de cotisations Urssaf (%)",
          r100(s.urssaf_rate),
          { type: "number", step: "0.01", min: 0, max: 100 },
          "12,30 % en 2026 pour la vente de marchandises (micro-entreprise)",
        )}
        {field("cfp_rate", "Contribution formation professionnelle (%)", r100(s.cfp_rate), {
          type: "number",
          step: "0.01",
          min: 0,
          max: 100,
        })}
        {field("stock_alert_days", "Alerte stock immobilisé (jours)", s.stock_alert_days, {
          type: "number",
          min: 1,
        })}
        {field("rotation_target_days", "Rotation cible (jours)", s.rotation_target_days, {
          type: "number",
          min: 1,
        })}
        {field("cash_limit", "Plafond d'encaissement en espèces (€)", s.cash_limit, {
          type: "number",
          step: "0.01",
          min: 0,
        })}
        {field(
          "quote_validity_days",
          "Validité des bons de commande (jours)",
          s.quote_validity_days,
          { type: "number", min: 1 },
        )}
        <label className="flex items-center gap-2 rounded-md border p-3 text-sm sm:col-span-2">
          <input
            type="checkbox"
            name="vat_on_margin"
            defaultChecked={company.tva_regime !== "franchise" && s.vat_on_margin}
            disabled={company.tva_regime === "franchise"}
            className="h-4 w-4"
          />
          <span>
            <strong>Régime de TVA sur la marge</strong> (art. 297 A du CGI).{" "}
            {company.tva_regime === "franchise"
              ? "Sans objet : votre statut est en franchise de TVA (Paramètres → Statut de l'entreprise)."
              : "Votre statut est assujetti à la TVA : cochez pour calculer la TVA sur la marge de vos VO achetés à des particuliers (à confirmer avec votre comptable)."}
          </span>
        </label>
        <div className="sm:col-span-2">
          <Label htmlFor="as-legal_mention">Mention légale sur les factures</Label>
          <Textarea
            id="as-legal_mention"
            name="legal_mention"
            defaultValue={s.legal_mention}
            rows={2}
            className="mt-1"
          />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
          {msg && (
            <span role="status" className="text-sm">
              {msg}
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}
