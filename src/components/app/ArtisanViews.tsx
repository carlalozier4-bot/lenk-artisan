import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { Calculator, ClipboardCopy, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, Gauge, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { aday, txt, useArtRefs } from "./ArtisanModule";
import {
  getArtSettings,
  markArtUrssaf,
  saveArt,
  saveArtSettings,
  sendArtSummaryNow,
} from "@/lib/artisan.functions";
import {
  DEFAULT_ART_SETTINGS,
  frMonth,
  goalSentence,
  milestoneState,
  monthKey,
  monthPoint,
  nowActions,
  pour,
  pourByWeight,
  prevMonthKey,
  productLabel,
  materialLabel,
  totalRate,
  type ArtRow,
  type ArtSettings,
  type Monthly,
  type ProductOverview,
} from "@/lib/artisan";
import { eur, pct } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const iso = () => new Date().toISOString().slice(0, 10);

function useArtSettings(companyId: string) {
  const read = useServerFn(getArtSettings);
  return useQuery({
    queryKey: ["art-settings", companyId],
    queryFn: () => read({ data: { companyId } }),
  });
}

/* ───────────── Tableau de bord : Accueil + Mon mois + Tableau de bord du classeur ───────────── */
export function ArtisanDashboard({ company }: { company: Company }) {
  const settings = useArtSettings(company.id);
  const refs = useArtRefs(company.id, [
    "art_monthly",
    "art_product_overview",
    "art_material_stock",
    "art_orders",
    "art_posts",
    "art_followers",
    "art_tasks",
    "art_reservations",
    "art_quote_requests",
    "art_milestones",
    "art_fixed_costs",
    "art_expenses",
  ]);
  const [month, setMonth] = useState(monthKey(new Date()));
  const sendNow = useServerFn(sendArtSummaryNow);
  const [mailState, setMailState] = useState("");
  const st: ArtSettings = settings.data ?? DEFAULT_ART_SETTINGS;
  const r = refs.data ?? {};
  const monthly = (r.art_monthly ?? []) as unknown as Monthly[];
  const products = (r.art_product_overview ?? []) as ProductOverview[];
  const orders = r.art_orders ?? [];
  const cur = monthPoint(monthly, month),
    prev = monthPoint(monthly, prevMonthKey(month));
  const onSale = products.filter((p) => p.on_sale !== false && p.net_margin !== null);
  const avgNet = onSale.length
    ? onSale.reduce((a, p) => a + num(p.net_margin), 0) / onSale.length
    : 0;
  const c = company as unknown as Record<string, string>;
  const actions = nowActions({
    settings: st,
    hasSiret: Boolean(c["siret"]),
    hasAddress: Boolean(c["address"]),
    orders,
    products,
    materials: r.art_material_stock ?? [],
    posts: r.art_posts ?? [],
    followers: r.art_followers ?? [],
    tasks: r.art_tasks ?? [],
    reservations: r.art_reservations ?? [],
    quotes: r.art_quote_requests ?? [],
    urssaf: monthly as never,
  });
  const totals = monthly.reduce(
    (a, m) => ({
      revenue: a.revenue + num(m.revenue),
      expenses: a.expenses + num(m.expenses),
      urssaf: a.urssaf + num(m.urssaf_due),
    }),
    { revenue: 0, expenses: 0, urssaf: 0 },
  );
  const net = totals.revenue - totals.expenses - totals.urssaf;
  const soldUnits = (until: string) =>
    orders
      .filter(
        (o) =>
          o.status !== "Annulée" && o.payment_status !== "Annulée" && String(o.ordered_on) <= until,
      )
      .reduce((a, o) => a + num(o.quantity), 0);
  const yearRevenue = monthly
    .filter((m) => String(m.month).slice(0, 4) === iso().slice(0, 4))
    .reduce((a, m) => a + num(m.revenue), 0);
  const fixed = (r.art_fixed_costs ?? [])
    .filter((f) => f.active !== false)
    .reduce((a, f) => a + num(f.monthly), 0);
  const cash =
    st.opening_balance === null
      ? null
      : st.opening_balance +
        orders
          .filter(
            (o) =>
              o.payment_status === "Payé" &&
              (!st.opening_balance_on || String(o.paid_on) >= st.opening_balance_on),
          )
          .reduce((a, o) => a + num(o.total_ttc), 0) -
        (r.art_expenses ?? [])
          .filter((e) => !st.opening_balance_on || String(e.spent_on) >= st.opening_balance_on)
          .reduce((a, e) => a + num(e.amount_ttc), 0) -
        monthly.filter((m) => m.paid_on).reduce((a, m) => a + num(m.urssaf_due), 0);
  const months = [
    ...new Set([monthKey(new Date()), ...monthly.map((m) => String(m.month).slice(0, 10))]),
  ]
    .sort()
    .reverse();
  const progress = st.monthly_net_goal
    ? Math.max(0, Math.min(1, cur.net / st.monthly_net_goal))
    : 0;
  const days = (() => {
    const d = new Date(`${month}T00:00:00`);
    const first = (d.getDay() + 6) % 7,
      last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const sales = new Set(
      orders
        .filter(
          (o) => String(o.ordered_on).slice(0, 7) === month.slice(0, 7) && o.status !== "Annulée",
        )
        .map((o) => Number(String(o.ordered_on).slice(8, 10))),
    );
    return { first, last, sales };
  })();

  return (
    <div className="space-y-6">
      <PageHeader
        pole={st.trade_name || company.name}
        title="Mon mois"
        description="Tout se met à jour tout seul à partir des commandes, des dépenses, de la fabrication et du stock."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Mois affiché"
              className="native-select"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {frMonth(m)}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              onClick={async () => {
                setMailState("…");
                try {
                  await sendNow({ data: { companyId: company.id } });
                  setMailState("Résumé envoyé ✓");
                } catch (e) {
                  setMailState(e instanceof Error ? e.message : "Envoi impossible");
                }
              }}
            >
              <Mail /> M'envoyer le résumé
            </Button>
          </div>
        }
      />
      {mailState && (
        <p role="status" className="text-sm">
          {mailState}
        </p>
      )}
      <Panel>
        <div className="space-y-3 p-5">
          <p className="text-base font-medium">
            {goalSentence(cur.net, st.monthly_net_goal, avgNet)}
          </p>
          <Gauge value={progress} tone={progress >= 1 ? "success" : "brand"} />
          {(r.art_milestones ?? [])
            .filter((m) => String(m.due_on) >= iso())
            .slice(0, 1)
            .map((m) => (
              <p key={m.id} className="text-sm text-muted-foreground">
                Prochain point d'étape le {aday(m.due_on)} : {num(m.target_units)} exemplaire(s)
                visé(s), {soldUnits(iso())} vendu(s) pour l'instant.
              </p>
            ))}
        </div>
      </Panel>
      <KpiGrid>
        <Kpi
          label="Argent disponible estimé"
          value={cash === null ? "—" : eur(cash)}
          hint={
            cash === null
              ? "Indique ton solde de départ dans Paramètres"
              : "Solde de départ + encaissements − dépenses − URSSAF payée"
          }
        />
        <Kpi
          label="CA encaissé ce mois-ci"
          value={eur(cur.revenue)}
          hint={`Mois précédent : ${eur(prev.revenue)}`}
        />
        <Kpi
          label="Résultat net ce mois-ci"
          value={eur(cur.net)}
          tone={cur.net >= 0 ? "success" : "danger"}
          hint={`Après dépenses et URSSAF estimée (${pct(totalRate(st), 2)})`}
        />
        <Kpi
          label="Actions à faire"
          value={String(actions.length)}
          tone={actions.length ? "warning" : "success"}
        />
      </KpiGrid>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Les chiffres du mois"
          subtitle={`${frMonth(month)} comparé à ${frMonth(prevMonthKey(month))}`}
        >
          <DataTable
            plain
            rows={[
              ["CA encaissé", eur(cur.revenue), eur(prev.revenue), eur(cur.revenue - prev.revenue)],
              [
                "Commandes passées",
                String(cur.orders),
                String(prev.orders),
                String(cur.orders - prev.orders),
              ],
              [
                "Exemplaires vendus",
                String(cur.units),
                String(prev.units),
                String(cur.units - prev.units),
              ],
              ["Panier moyen", eur(cur.basket), eur(prev.basket), eur(cur.basket - prev.basket)],
              [
                "Dépenses",
                eur(cur.expenses),
                eur(prev.expenses),
                eur(cur.expenses - prev.expenses),
              ],
              ["URSSAF estimée", eur(cur.urssaf), eur(prev.urssaf), eur(cur.urssaf - prev.urssaf)],
              ["Résultat net", eur(cur.net), eur(prev.net), eur(cur.net - prev.net)],
            ].map((x, i) => ({ id: String(i), x }))}
            cols={[
              { key: "k", label: "Indicateur", render: (r) => r.x[0] },
              { key: "a", label: "Ce mois", align: "right", render: (r) => r.x[1] },
              { key: "b", label: "Mois précédent", align: "right", render: (r) => r.x[2] },
              { key: "c", label: "Écart", align: "right", render: (r) => r.x[3] },
            ]}
          />
        </Panel>
        <Panel title="À faire maintenant" subtitle="La liste se vide quand c'est fait">
          {actions.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">Rien d'urgent.</p>
          ) : (
            <ul className="divide-y text-sm">
              {actions.map((a) => (
                <li key={a} className="px-4 py-2">
                  {a}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Le calendrier du mois" subtitle="Les jours colorés ont des ventes">
          <div className="grid grid-cols-7 gap-1 p-4 text-center text-xs">
            {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
              <div key={d} className="font-medium text-muted-foreground">
                {d}
              </div>
            ))}
            {Array.from({ length: days.first }, (_, i) => (
              <div key={`e${i}`} />
            ))}
            {Array.from({ length: days.last }, (_, i) => i + 1).map((d) => (
              <div
                key={d}
                className={`rounded-md py-2 ${days.sales.has(d) ? "bg-accent font-semibold text-accent-foreground" : "bg-muted/40"}`}
              >
                {d}
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Stock des produits" subtitle="Prêts à vendre, vendus, disponibles">
          <DataTable
            rows={products.filter((p) => p.on_sale !== false)}
            cols={[
              { key: "p", label: "Produit", render: (p) => productLabel(p) },
              { key: "r", label: "Prêts", align: "right", render: (p) => String(num(p.ready)) },
              { key: "s", label: "Vendus", align: "right", render: (p) => String(num(p.sold)) },
              {
                key: "a",
                label: "Dispo",
                align: "right",
                render: (p) =>
                  p.low ? (
                    <Status tone="warning">{num(p.available)}</Status>
                  ) : (
                    String(num(p.available))
                  ),
              },
            ]}
          />
        </Panel>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Depuis le début">
          <DataTable
            plain
            rows={[
              ["CA encaissé", eur(totals.revenue)],
              ["Dépenses", eur(totals.expenses)],
              ["Cotisations URSSAF estimées", eur(totals.urssaf)],
              ["Résultat net", eur(net)],
              ["Budget de départ restant", st.start_budget ? eur(st.start_budget + net) : "—"],
              ["Charges fixes par mois", eur(fixed)],
              [
                "Plafond micro restant cette année",
                eur(Math.max(0, st.micro_ceiling - yearRevenue)),
              ],
            ].map((x, i) => ({ id: String(i), x }))}
            cols={[
              { key: "k", label: "", render: (r) => r.x[0] },
              { key: "v", label: "", align: "right", render: (r) => r.x[1] },
            ]}
          />
        </Panel>
        <Panel
          title="Points d'étape"
          subtitle="Critères d'arrêt ou de développement"
          actions={
            <Link to="/points-etape" className="text-xs underline">
              Modifier
            </Link>
          }
        >
          {(r.art_milestones ?? []).length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">
              Aucun point d'étape. Ajoutez-en dans « Points d'étape ».
            </p>
          ) : (
            <DataTable
              rows={r.art_milestones ?? []}
              cols={[
                { key: "l", label: "Étape", render: (m) => txt(m.label) },
                { key: "d", label: "Date", render: (m) => aday(m.due_on) },
                {
                  key: "t",
                  label: "Visé",
                  align: "right",
                  render: (m) => String(num(m.target_units)),
                },
                {
                  key: "v",
                  label: "Vendus",
                  align: "right",
                  render: (m) => String(soldUnits(String(m.due_on))),
                },
                {
                  key: "s",
                  label: "Où tu en es",
                  render: (m) => {
                    const x = milestoneState(m, soldUnits(String(m.due_on)));
                    return <Status tone={x.tone}>{x.label}</Status>;
                  },
                },
                { key: "dec", label: "Décision prévue", render: (m) => txt(m.decision) },
              ]}
            />
          )}
        </Panel>
      </div>
    </div>
  );
}

/* ───────────── Livre des recettes ───────────── */
export function ArtisanReceipts({ company }: { company: Company }) {
  const refs = useArtRefs(company.id, ["art_receipts_book"]);
  const rows = [...(refs.data?.art_receipts_book ?? [])].sort((a, b) =>
    String(a.paid_on).localeCompare(String(b.paid_on)),
  );
  const csv = () => {
    const lines = [
      [
        "Date d'encaissement",
        "N° facture",
        "Cliente",
        "Nature",
        "Montant TTC",
        "Moyen de paiement",
      ],
      ...rows.map((r) => [
        aday(r.paid_on),
        txt(r.invoice_number),
        txt(r.customer),
        txt(r.nature),
        num(r.total_ttc).toFixed(2).replace(".", ","),
        txt(r.payment_method),
      ]),
    ];
    const blob = new Blob(
      [
        "﻿" +
          lines.map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "livre-des-recettes.csv";
    a.click();
  };
  return (
    <>
      <PageHeader
        pole="Argent"
        title="Livre des recettes"
        description="Registre obligatoire de la micro-entreprise : il se remplit tout seul avec chaque commande payée, dans l'ordre des encaissements."
        actions={
          <Button variant="outline" onClick={csv} disabled={!rows.length}>
            Exporter (CSV)
          </Button>
        }
      />
      <KpiGrid>
        <Kpi label="Encaissements" value={String(rows.length)} />
        <Kpi label="Total encaissé" value={eur(rows.reduce((a, r) => a + num(r.total_ttc), 0))} />
      </KpiGrid>
      <Panel title={`${rows.length} encaissement(s)`}>
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Aucun encaissement : il apparaîtra dès qu'une commande passe en « Payé ».
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[
              { key: "d", label: "Date", render: (r) => aday(r.paid_on) },
              { key: "f", label: "N° facture", render: (r) => txt(r.invoice_number) },
              { key: "c", label: "Cliente", render: (r) => txt(r.customer) },
              { key: "n", label: "Nature", render: (r) => txt(r.nature) },
              {
                key: "m",
                label: "Montant TTC",
                align: "right",
                render: (r) => eur(num(r.total_ttc)),
              },
              { key: "p", label: "Moyen", render: (r) => txt(r.payment_method) },
            ]}
          />
        )}
      </Panel>
    </>
  );
}

/* ───────────── URSSAF ───────────── */
export function ArtisanUrssaf({ company }: { company: Company }) {
  const settings = useArtSettings(company.id);
  const refs = useArtRefs(company.id, ["art_monthly"]);
  const mark = useServerFn(markArtUrssaf);
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const st = settings.data ?? DEFAULT_ART_SETTINGS;
  const rows = [...(refs.data?.art_monthly ?? [])].sort((a, b) =>
    String(b.month).localeCompare(String(a.month)),
  );
  const toggle = async (r: ArtRow, k: "declared_on" | "paid_on") => {
    setError("");
    try {
      await mark({
        data: {
          companyId: company.id,
          month: String(r.month).slice(0, 10),
          declared_on:
            k === "declared_on"
              ? r.declared_on
                ? null
                : iso()
              : ((r.declared_on as string | null) ?? null),
          paid_on:
            k === "paid_on" ? (r.paid_on ? null : iso()) : ((r.paid_on as string | null) ?? null),
        },
      });
      await qc.invalidateQueries({ queryKey: ["art-refs", company.id] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mise à jour impossible");
    }
  };
  return (
    <>
      <PageHeader
        pole="Argent"
        title="URSSAF"
        description={`Déclaration mensuelle du CA encaissé, même à 0 €. Taux appliqué : ${pct(totalRate(st), 2)} (cotisations${st.acre ? " avec ACRE" : ""}, formation, chambre des métiers${st.vl ? ", versement libératoire" : ""}) — modifiable dans Paramètres. À déclarer sur autoentrepreneur.urssaf.fr.`}
      />
      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <Panel title="Mois par mois">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            Les mois apparaissent dès la première vente ou dépense.
          </p>
        ) : (
          <DataTable
            rows={rows}
            cols={[
              { key: "m", label: "Mois", render: (r) => frMonth(r.month) },
              {
                key: "ca",
                label: "CA encaissé",
                align: "right",
                render: (r) => eur(num(r.revenue)),
              },
              {
                key: "due",
                label: "À payer (estimé)",
                align: "right",
                render: (r) => eur(num(r.urssaf_due)),
              },
              { key: "b", label: "À déclarer avant le", render: (r) => aday(r.declare_before) },
              {
                key: "d",
                label: "Déclaré",
                render: (r) => (
                  <Button
                    size="sm"
                    variant={r.declared_on ? "secondary" : "outline"}
                    onClick={() => void toggle(r, "declared_on")}
                  >
                    {r.declared_on ? `Oui, le ${aday(r.declared_on)}` : "Non"}
                  </Button>
                ),
              },
              {
                key: "p",
                label: "Payé",
                render: (r) => (
                  <Button
                    size="sm"
                    variant={r.paid_on ? "secondary" : "outline"}
                    onClick={() => void toggle(r, "paid_on")}
                  >
                    {r.paid_on ? `Oui, le ${aday(r.paid_on)}` : "Non"}
                  </Button>
                ),
              },
            ]}
          />
        )}
      </Panel>
    </>
  );
}

/* ───────────── Calculateur bougies & fondants (bougies, fondants, savons…) ───────────── */
export function ArtisanCalculator({ company }: { company: Company }) {
  const refs = useArtRefs(company.id, ["art_products", "art_materials"]);
  const save = useServerFn(saveArt);
  const qc = useQueryClient();
  const [v, setV] = useState({
    waterMl: 130,
    density: 0.9,
    fragrancePct: 10,
    dyePct: 0,
    units: 3,
    lossPct: 10,
    targetG: 25,
  });
  const [mode, setMode] = useState<"bougie" | "fondant">("bougie");
  const [target, setTarget] = useState({
    product: "",
    wax: "",
    fragrance: "",
    dye: "",
    part: "Bougie",
  });
  const [msg, setMsg] = useState("");
  const res = mode === "bougie" ? pour(v) : pourByWeight(v);
  const field = (k: keyof typeof v, label: string, hint: string, step = "0.01") => (
    <div>
      <Label htmlFor={`calc-${k}`}>{label}</Label>
      <Input
        id={`calc-${k}`}
        type="number"
        min={0}
        step={step}
        value={v[k]}
        onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })}
        className="mt-1"
      />
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
  const products = refs.data?.art_products ?? [],
    materials = refs.data?.art_materials ?? [];
  async function toRecipe(e: FormEvent) {
    e.preventDefault();
    setMsg("");
    try {
      const lines: [string, number][] = [
        [target.wax, res.waxPerUnit],
        [target.fragrance, res.fragrancePerUnit],
        [target.dye, res.dyePerUnit],
      ];
      let n = 0;
      for (const [material, qty] of lines) {
        if (!material || !(qty > 0)) continue;
        await save({
          data: {
            table: "art_recipe_lines",
            companyId: company.id,
            values: {
              product_id: target.product,
              material_id: material,
              part: target.part,
              quantity: qty,
              notes: `Calculateur : moule ${v.waterMl} ml, parfum ${v.fragrancePct} %`,
            },
          },
        });
        n++;
      }
      await qc.invalidateQueries({ queryKey: ["art-refs", company.id] });
      setMsg(
        `${n} ligne(s) ajoutée(s) à la recette. Vérifiez-les dans « Recettes & prix de revient ».`,
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Ajout impossible");
    }
  }
  const sel = (
    k: "product" | "wax" | "fragrance" | "dye",
    label: string,
    options: ArtRow[],
    format: (r: ArtRow) => string,
    required = false,
  ) => (
    <div>
      <Label htmlFor={`t-${k}`}>{label}</Label>
      <select
        id={`t-${k}`}
        required={required}
        className="native-select mt-1 w-full"
        value={target[k]}
        onChange={(e) => setTarget({ ...target, [k]: e.target.value })}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {format(o)}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <>
      <PageHeader
        pole="Catalogue & fabrication"
        title="Calculateur bougies & fondants"
        description="Cire, parfum et colorant à peser. Pour le volume, remplissez le moule d'eau et mesurez-la : c'est le chiffre le plus juste."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Ce que vous coulez"
          actions={
            <div role="radiogroup" aria-label="Type de coulée" className="flex gap-1">
              {(["bougie", "fondant"] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={mode === m ? "default" : "outline"}
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => {
                    setMode(m);
                    setTarget((t) => ({ ...t, part: m === "bougie" ? "Bougie" : "Fondants" }));
                  }}
                >
                  {m === "bougie" ? "Bougie (volume du moule)" : "Fondant (poids visé)"}
                </Button>
              ))}
            </div>
          }
        >
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            {mode === "bougie" ? (
              <>
                {field(
                  "waterMl",
                  "Volume d'eau du moule (ml)",
                  "Un exemplaire : remplissez le moule d'eau et pesez-la (1 g = 1 ml)",
                  "1",
                )}
                {field(
                  "density",
                  "Densité de la cire",
                  "0,86 à 0,92 pour la plupart des cires végétales (0,9 par défaut)",
                )}
              </>
            ) : (
              field(
                "targetG",
                "Poids visé par fondant (g)",
                "Cire + parfum : 25 g par défaut",
                "0.5",
              )
            )}
            {field(
              "fragrancePct",
              mode === "bougie" ? "Parfum (% du poids de cire)" : "Parfum (% du poids du fondant)",
              "Respectez le maximum IFRA de la fiche du parfum (cire coco : 5 à 12 %)",
            )}
            {field("dyePct", "Colorant (%)", "0 si vous ne colorez pas")}
            {field("units", "Exemplaires à couler", "", "1")}
            {field("lossPct", "Marge de perte (%)", "Cire restée dans le pichet")}
          </div>
        </Panel>
        <Panel title="À peser">
          <div className="p-5">
            <KpiGrid>
              <Kpi
                icon={Calculator}
                label="Cire à peser"
                value={`${res.waxToWeigh} g`}
                hint={`${res.waxPerUnit} g par exemplaire`}
              />
              <Kpi
                label="Parfum à peser"
                value={`${res.fragranceToWeigh} g`}
                hint={`${res.fragrancePerUnit} g par exemplaire`}
              />
              <Kpi
                label="Colorant"
                value={`${res.dyeToWeigh.toLocaleString("fr-FR")} g`}
                hint={`${res.dyePerUnit} g par exemplaire`}
              />
              <Kpi label="Poids d'un exemplaire" value={`${res.totalPerUnit} g`} />
            </KpiGrid>
          </div>
        </Panel>
      </div>
      <Panel
        title="Enregistrer dans la recette"
        subtitle="Les quantités par exemplaire servent au coût de revient et au retrait automatique du stock"
        className="mt-6"
      >
        <form onSubmit={toRecipe} className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
          {sel("product", "Produit *", products, productLabel, true)}
          <div>
            <Label htmlFor="t-part">Partie</Label>
            <select
              id="t-part"
              className="native-select mt-1 w-full"
              value={target.part}
              onChange={(e) => setTarget({ ...target, part: e.target.value })}
            >
              {["Bougie", "Fondants", "Pièce principale", "Finition"].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
          {sel("wax", "Cire", materials, materialLabel)}
          {sel("fragrance", "Parfum", materials, materialLabel)}
          {sel("dye", "Colorant", materials, materialLabel)}
          <div className="flex items-end">
            <Button type="submit" disabled={!target.product}>
              Ajouter à la recette
            </Button>
          </div>
          {msg && (
            <p role="status" className="text-sm sm:col-span-2 xl:col-span-3">
              {msg}
            </p>
          )}
        </form>
      </Panel>
    </>
  );
}

/* ───────────── Paramètres de l'atelier ───────────── */
export function ArtisanSettingsPanel({ company }: { company: Company }) {
  const settings = useArtSettings(company.id);
  const save = useServerFn(saveArtSettings);
  const qc = useQueryClient();
  const [form, setForm] = useState<ArtSettings>(DEFAULT_ART_SETTINGS);
  const [state, setState] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (settings.data) setForm(settings.data);
  }, [settings.data]);
  const set = <K extends keyof ArtSettings>(k: K, v: ArtSettings[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const text = (k: keyof ArtSettings, label: string, hint = "") => (
    <div>
      <Label htmlFor={`s-${k}`}>{label}</Label>
      <Input
        id={`s-${k}`}
        className="mt-1"
        value={String(form[k] ?? "")}
        onChange={(e) => set(k, e.target.value as never)}
      />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const number = (k: keyof ArtSettings, label: string, hint = "", percent = false) => (
    <div>
      <Label htmlFor={`s-${k}`}>{label}</Label>
      <Input
        id={`s-${k}`}
        type="number"
        step="0.01"
        className="mt-1"
        value={
          form[k] === null
            ? ""
            : percent
              ? Math.round(Number(form[k]) * 10000) / 100
              : Number(form[k])
        }
        onChange={(e) =>
          set(
            k,
            (e.target.value === ""
              ? k === "opening_balance"
                ? null
                : 0
              : percent
                ? Number(e.target.value) / 100
                : Number(e.target.value)) as never,
          )
        }
      />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const date = (k: "sales_start_on" | "opening_balance_on", label: string, hint = "") => (
    <div>
      <Label htmlFor={`s-${k}`}>{label}</Label>
      <Input
        id={`s-${k}`}
        type="date"
        className="mt-1"
        value={form[k] ?? ""}
        onChange={(e) => set(k, e.target.value || null)}
      />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const check = (
    k: "acre" | "vl" | "auto_invoice" | "auto_reminders" | "morning_summary" | "public_enabled",
    label: string,
    hint = "",
  ) => (
    <label className="flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-1 h-4 w-4"
        checked={form[k]}
        onChange={(e) => set(k, e.target.checked)}
      />
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const api = form.public_slug ? `${origin}/api/boutique?b=${form.public_slug}` : "";
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("…");
    try {
      const { ...values } = form;
      await save({
        data: {
          companyId: company.id,
          ...values,
          public_slug: values.public_slug ? values.public_slug.trim().toLowerCase() : null,
        },
      });
      await qc.invalidateQueries({ queryKey: ["art-settings", company.id] });
      setState("Paramètres enregistrés ✓");
    } catch (err) {
      setState(err instanceof Error ? err.message : "Enregistrement impossible");
    }
  }
  return (
    <Panel
      title="Paramètres de l'atelier"
      subtitle="Toutes les pages lisent ces valeurs : marges, URSSAF, objectifs, factures, boutique en ligne"
    >
      <form onSubmit={submit} className="space-y-6 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          {text("trade_name", "Nom commercial")}
          {text(
            "tagline",
            "Signature (factures)",
            "Ex. Artisanat d'art · Créations lumineuses et parfumées",
          )}
          {text("maker_name", "Prénom et nom de l'artisane", "Apparaît sur les étiquettes CLP")}
          {text(
            "maker_address",
            "Adresse (étiquettes CLP)",
            "Obligatoire sur les étiquettes des produits parfumés",
          )}
          {date("sales_start_on", "Date de début des ventes")}
          {number("start_budget", "Budget de départ (€)", "À ne pas dépasser")}
          {number("monthly_net_goal", "Objectif de revenu net mensuel (€)")}
          {number(
            "shipping_cost",
            "Frais de port moyen (€)",
            "Remplacez-le par votre vrai coût après le premier envoi",
          )}
          {number(
            "stock_alert",
            "Seuil d'alerte stock produits",
            "Alerte quand il reste ce nombre d'exemplaires ou moins",
          )}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Micro-entreprise (vente de marchandises)</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            {number(
              "urssaf_rate",
              "Cotisations (%)",
              "12,3 % en 2026 (service-public.gouv.fr)",
              true,
            )}
            {number("acre_rate", "Taux avec ACRE (%)", "", true)}
            {number("cfp_rate", "Formation professionnelle (%)", "0,3 % artisan", true)}
            {number("cma_rate", "Chambre des métiers (%)", "À vérifier chaque année", true)}
            {number("vl_rate", "Versement libératoire (%)", "1 % pour la vente", true)}
            {number("micro_ceiling", "Plafond de CA micro (€)")}
          </div>
          <div className="mt-3 flex flex-wrap gap-6">
            {check("acre", "ACRE obtenue")}
            {check("vl", "Versement libératoire de l'impôt")}
          </div>
          <p className="mt-2 text-sm">
            Taux total prélevé sur le CA encaissé : <strong>{pct(totalRate(form), 2)}</strong>
          </p>
          <div className="mt-3">{text("vat_mention", "Mention TVA sur les factures")}</div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Trésorerie</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {number("opening_balance", "Solde du compte au départ (€)")}
            {date(
              "opening_balance_on",
              "Date du solde de départ",
              "Les encaissements et dépenses à partir de cette date sont comptés",
            )}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">Automatismes</h3>
          <div className="space-y-3">
            {check(
              "auto_invoice",
              "Envoyer la facture toute seule dès qu'une commande passe en « Payé »",
              "PDF en pièce jointe, à l'e-mail de la cliente",
            )}
            {check(
              "auto_reminders",
              "Relancer tout seul les devis sans réponse (7 jours) et les factures non payées (15 jours)",
              "Un e-mail poli à la cliente, deux relances au plus",
            )}
            {check(
              "morning_summary",
              "Recevoir le résumé chaque matin",
              "Objectif du mois, chiffres et liste « À faire maintenant »",
            )}
            {text(
              "notify_email",
              "E-mail où être prévenue (commandes, réservations, résumé)",
              "Vide : l'e-mail de l'entreprise",
            )}
            <div>
              <Label htmlFor="s-candle">Consignes bougie (étiquettes, NF EN 15494)</Label>
              <Textarea
                id="s-candle"
                className="mt-1"
                rows={3}
                value={form.candle_instructions}
                onChange={(e) => set("candle_instructions", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="s-melt">Consignes fondant (étiquettes)</Label>
              <Textarea
                id="s-melt"
                className="mt-1"
                rows={2}
                value={form.melt_instructions}
                onChange={(e) => set("melt_instructions", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="s-candle">Consignes bougie (étiquettes, NF EN 15494)</Label>
              <Textarea
                id="s-candle"
                className="mt-1"
                rows={3}
                value={form.candle_instructions}
                onChange={(e) => set("candle_instructions", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="s-melt">Consignes fondant (étiquettes)</Label>
              <Textarea
                id="s-melt"
                className="mt-1"
                rows={2}
                value={form.melt_instructions}
                onChange={(e) => set("melt_instructions", e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="s-footer">Pied de facture</Label>
              <Textarea
                id="s-footer"
                className="mt-1"
                rows={2}
                value={form.invoice_footer}
                onChange={(e) => set("invoice_footer", e.target.value)}
              />
            </div>
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">
            Boutique en ligne (précommandes, liste d'attente, devis)
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {text(
              "public_slug",
              "Identifiant de la boutique",
              "Minuscules et tirets, ex. petit-theatre-de-cire",
            )}
            {text(
              "payment_provider",
              "Solution de paiement",
              "Ex. Revolut Business, SumUp, Stripe",
            )}
          </div>
          <div className="mt-3">
            {check(
              "public_enabled",
              "Ouvrir la boutique : le site peut lire le stock et envoyer des réservations",
            )}
          </div>
          {api && (
            <div className="mt-3 rounded-md bg-muted p-3 text-xs">
              <p className="mb-1 font-medium">
                Adresse à donner à votre site (remplace l'ancienne adresse Apps Script /exec) :
              </p>
              <code className="break-all">{api}</code>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(api);
                  setCopied(true);
                }}
              >
                <ClipboardCopy /> {copied ? "Copiée ✓" : "Copier"}
              </Button>
              <p className="mt-2 font-medium">Formulaire à partager en bio Instagram et TikTok :</p>
              <code className="break-all">{`${origin}/precommande?b=${form.public_slug}`}</code>
              <p className="mt-1 text-muted-foreground">
                GET : stock restant · POST (JSON) :{" "}
                {"{ coffret, quantite, prenom, email, pour, message, options }"}, ou type « attente
                » / « devis ».
              </p>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit">Enregistrer les paramètres</Button>
          {state && (
            <span role="status" className="text-sm">
              {state}
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}

/* ───────────── Démonstration (visiteurs non connectés) ───────────── */
export function ArtisanDemoDashboard() {
  return (
    <>
      <PageHeader
        pole="Démonstration"
        title="Mon mois"
        description="Un exemple d'atelier de bougies : commandes, fabrication, stock de matières, marges et URSSAF calculés tout seuls."
      />
      <KpiGrid>
        <Kpi label="CA encaissé ce mois-ci" value={eur(624)} />
        <Kpi label="Résultat net ce mois-ci" value={eur(318.4)} tone="success" />
        <Kpi label="Exemplaires vendus" value="16" />
        <Kpi label="Actions à faire" value="5" tone="warning" />
      </KpiGrid>
      <Panel title="À faire maintenant">
        <ul className="divide-y text-sm">
          {[
            "Préparer la commande CMD-2027-014",
            "Fabriquer 3 Zeste pour retrouver le stock prévu",
            "Racheter : mèches ECO 6",
            "2 réservation(s) du site à traiter (envoyer le lien de paiement)",
            "Noter tes abonnés Instagram et TikTok de la semaine",
          ].map((a) => (
            <li key={a} className="px-4 py-2">
              {a}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
