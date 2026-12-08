import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listBusiness } from "@/lib/btp.functions";
import {
  getFiscalRules,
  getFollowUp,
  saveDeclaration,
  saveFiscalSettings,
} from "@/lib/follow-up.functions";
import { fiscalMonth } from "@/lib/follow-up";
import {
  computePareFeu,
  microStatusFor,
  ruleAt,
  sumYear,
  vatStatusFor,
  type ThresholdStatus,
} from "@/lib/fiscal-pare-feu";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Panel, DataTable, Kpi, KpiGrid } from "./ui";
import { eur } from "@/lib/fmt";
import { useBankBalance } from "./useBankBalance";

const MONTHS = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];
const pct = (value: number) => `${value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;

const statusClass = {
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
} as const;

const alertTone = {
  ok: "border-border bg-card",
  watch: "border-amber bg-warning-soft",
  over_base: "border-amber bg-warning-soft",
  over_ceiling: "border-destructive bg-danger-soft",
  unknown: "border-border bg-muted",
  not_applicable: "border-border bg-muted",
} as const;

function ThresholdCard({ status }: { status: ThresholdStatus }) {
  const ratio = status.ratio === null ? null : Math.min(status.ratio, 1);
  const bar =
    status.level === "over_ceiling"
      ? "bg-destructive"
      : status.level === "ok"
        ? "bg-primary"
        : "bg-amber";
  return (
    <div
      role={
        status.level === "over_ceiling" || status.level === "over_base" || status.level === "watch"
          ? "alert"
          : "status"
      }
      className={`rounded-lg border p-4 ${alertTone[status.level]}`}
    >
      <div className="text-sm font-semibold">{status.title}</div>
      {ratio !== null && (
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full ${bar}`} style={{ width: `${ratio * 100}%` }} />
          </div>
          <span className="text-xs tabular text-muted-foreground">
            {Math.round((status.ratio ?? 0) * 100)} %
          </span>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{status.message}</p>
      {status.sources.length > 0 && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Source : {status.sources.join(" ; ")}
        </p>
      )}
    </div>
  );
}

function SettingsPanel({ company }: { company: Company }) {
  const bank = useBankBalance(company);
  const save = useServerFn(saveFiscalSettings),
    qc = useQueryClient();
  const [v, setV] = useState({
    vatRegime: company.tva_regime === "franchise" ? "franchise" : "reel",
    urssafRate: String(company.urssaf_rate),
    acre: company.acre,
    liberatoryTax: company.liberatory_tax,
    liberatoryRate: String(company.liberatory_rate),
    cfeRate: String(company.cfe_provision_rate),
    safetyCushion: String(company.safety_cushion),
    bankBalance: String(company.bank_balance),
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await save({
        data: {
          companyId: company.id,
          vatRegime: v.vatRegime as "franchise" | "reel",
          urssafRate: Number(v.urssafRate),
          acre: v.acre,
          liberatoryTax: v.liberatoryTax,
          liberatoryRate: Number(v.liberatoryRate),
          cfeRate: Number(v.cfeRate),
          safetyCushion: Number(v.safetyCushion),
          bankBalance: Number(v.bankBalance),
        },
      });
      await qc.invalidateQueries({ queryKey: ["company"] });
      setMessage("Paramètres enregistrés.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  const num = (
    key: "urssafRate" | "liberatoryRate" | "cfeRate" | "safetyCushion" | "bankBalance",
    label: string,
    step = "0.01",
  ) => (
    <div>
      <Label htmlFor={`fs-${key}`}>{label}</Label>
      <Input
        id={`fs-${key}`}
        type="number"
        step={step}
        className="mt-1"
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
      />
    </div>
  );
  return (
    <Panel
      title="Paramètres fiscaux"
      subtitle="Vos taux et votre régime. Le logiciel s’adapte quand votre entreprise évolue."
    >
      <form onSubmit={submit} className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <Label htmlFor="fs-vat">Régime de TVA</Label>
          <select
            id="fs-vat"
            className="native-select mt-1"
            value={v.vatRegime}
            onChange={(e) => setV({ ...v, vatRegime: e.target.value })}
          >
            <option value="franchise">Franchise en base de TVA</option>
            <option value="reel">Assujetti à la TVA</option>
          </select>
        </div>
        {num("urssafRate", "Taux de cotisations combiné (%)")}
        <div className="flex items-end gap-2 pb-2">
          <Switch id="fs-acre" checked={v.acre} onCheckedChange={(acre) => setV({ ...v, acre })} />
          <Label htmlFor="fs-acre">Bénéficiaire de l’ACRE (information)</Label>
        </div>
        <div className="flex items-end gap-2 pb-2">
          <Switch
            id="fs-vl"
            checked={v.liberatoryTax}
            onCheckedChange={(liberatoryTax) => setV({ ...v, liberatoryTax })}
          />
          <Label htmlFor="fs-vl">Versement libératoire de l’impôt</Label>
        </div>
        {num("liberatoryRate", "Taux du versement libératoire (%)")}
        {num("cfeRate", "Provision CFE (% du CA encaissé)")}
        {num("safetyCushion", "Matelas de sécurité (€)", "1")}
        {bank.source === "journal" ? <p className="text-sm text-muted-foreground sm:col-span-2">Solde bancaire : <strong>{eur(bank.balance)}</strong>, calculé automatiquement depuis votre journal bancaire (Livre de comptes › Journal bancaire). Le solde saisi à la main ({eur(company.bank_balance)}) n’est plus utilisé.</p> : num("bankBalance", "Solde bancaire de départ (€) — utilisé tant qu’aucun compte bancaire n’est ouvert", "0.01")}
        <div className="flex items-end">
          <Button type="submit" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
        {message && (
          <p role="status" className="text-sm sm:col-span-2 lg:col-span-3">
            {message}
          </p>
        )}
      </form>
    </Panel>
  );
}

export function FiscalWorkspace({ company }: { company: Company }) {
  const bank = useBankBalance(company);
  const list = useServerFn(listBusiness),
    read = useServerFn(getFollowUp),
    readRules = useServerFn(getFiscalRules),
    save = useServerFn(saveDeclaration),
    qc = useQueryClient();
  const [year, setYear] = useState(new Date().getFullYear()),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const invoices = useQuery({
    queryKey: ["business", company.id, "invoices"],
    queryFn: () => list({ data: { companyId: company.id, table: "invoices" } }),
  });
  const expenses = useQuery({
    queryKey: ["business", company.id, "expenses"],
    queryFn: () => list({ data: { companyId: company.id, table: "expenses" } }),
  });
  const follow = useQuery({
    queryKey: ["follow-up", company.id],
    queryFn: () => read({ data: { companyId: company.id } }),
  });
  const rules = useQuery({ queryKey: ["fiscal-rules"], queryFn: () => readRules() });

  const rows = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, "0")}`,
      declaration = follow.data?.declarations.find((d) => d.month === month),
      rate = Number(declaration?.contribution_rate ?? company.urssaf_rate);
    return {
      index: i,
      month,
      rate,
      status: declaration?.status ?? "À préparer",
      ...fiscalMonth(
        company.id,
        month,
        follow.data?.receipts ?? [],
        invoices.data ?? [],
        expenses.data ?? [],
        rate,
      ),
    };
  });
  const totals = sumYear(rows);
  const receiptsOfYear = (follow.data?.receipts ?? []).filter(
    (r) => r.company_id === company.id && r.received_on.startsWith(`${year}-`),
  );
  const collectedTTC = receiptsOfYear.reduce((s, r) => s + Number(r.amount_ttc), 0);

  const refDate = `${year}-12-31`;
  const vat = vatStatusFor({ revenueHT: totals.collectedHT, vatRegime: company.tva_regime, activity: company.micro_activity, rules: rules.data ?? [], refDate });
  const micro = microStatusFor({ revenueHT: totals.collectedHT, taxRegime: company.tax_regime, activity: company.micro_activity, servicesShare: company.micro_services_share, rules: rules.data ?? [], refDate });
  const pare = computePareFeu({
    collectedHT: totals.collectedHT,
    collectedTTC,
    contributionRate: company.urssaf_rate,
    liberatory: company.liberatory_tax,
    liberatoryRate: company.liberatory_rate,
    cfeRate: company.cfe_provision_rate,
    safetyCushion: company.safety_cushion,
    vatRegime: company.tva_regime,
    cash: bank.balance,
  });

  async function update(row: (typeof rows)[number], status: string, rate: number) {
    setBusy(true);
    setError("");
    try {
      if (status !== "À préparer" && status !== "Déclaré" && status !== "Payé") return;
      await save({ data: { companyId: company.id, month: row.month, status, rate } });
      await qc.invalidateQueries({ queryKey: ["follow-up", company.id] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }

  const failed = invoices.error || expenses.error || follow.error;
  const loading = invoices.isPending || expenses.isPending || follow.isPending;
  const statusTone = (s: string) =>
    (s === "Payé" ? "success" : s === "Déclaré" ? "info" : "warning") as
      "success" | "info" | "warning";

  return (
    <>
      <PageHeader
        pole={company.name}
        title="Fiscalité & charges"
        description={`Taux combiné actif : ${pct(company.urssaf_rate)}${company.liberatory_tax ? ` · versement libératoire ${pct(company.liberatory_rate)}` : ""} · ${company.tva_regime === "franchise" ? "franchise en base de TVA" : "assujetti à la TVA"}`}
        actions={
          <Input
            aria-label="Année fiscale"
            type="number"
            min="2000"
            max="2100"
            className="w-28"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          />
        }
      />
      {error && (
        <p role="alert" className="mb-3 text-destructive">
          {error}
        </p>
      )}
      {failed ? (
        <p role="alert">Les montants n’ont pas pu être chargés.</p>
      ) : loading ? (
        <p role="status">Chargement…</p>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-3 md:grid-cols-2">
            <ThresholdCard status={vat} />
            <ThresholdCard status={micro} />
          </div>
          <KpiGrid>
            <Kpi
              label={`CA encaissé HT ${year}`}
              value={eur(totals.collectedHT)}
              hint={`Facturé HT : ${eur(totals.billedHT)}`}
            />
            <Kpi
              label="Charges estimées"
              value={eur(totals.contributions)}
              hint="Cotisations sur le CA encaissé"
              tone="warning"
            />
            <Kpi
              label="Réserves à isoler"
              value={eur(pare.totalReserves)}
              hint="Pare-feu fiscal et sécurité"
            />
            <Kpi
              label="Reste à vivre"
              value={eur(pare.leftToLive)}
              hint="Solde bancaire moins les réserves"
              tone={pare.leftToLive > 0 ? "success" : "danger"}
            />
          </KpiGrid>

          <Panel
            title={`Déclaration mensuelle · ${year}`}
            subtitle="Encaissements à vérifier avant déclaration. Aucune déclaration n’est transmise par le logiciel."
          >
            <DataTable
              rows={rows}
              cols={[
                { key: "month", label: "Mois", render: (r) => `${MONTHS[r.index]} ${year}` },
                {
                  key: "billed",
                  label: "Facturé HT",
                  align: "right",
                  render: (r) => eur(r.billedHT),
                },
                {
                  key: "ca",
                  label: "CA encaissé HT",
                  align: "right",
                  render: (r) => eur(r.collectedHT),
                },
                {
                  key: "rate",
                  label: "Taux (%)",
                  render: (r) => (
                    <Input
                      key={`${r.month}-${r.rate}`}
                      aria-label={`Taux ${r.month}`}
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      className="w-20"
                      defaultValue={r.rate}
                      disabled={busy}
                      onBlur={(e) => {
                        const rate = Number(e.target.value);
                        if (rate !== r.rate) void update(r, r.status, rate);
                      }}
                    />
                  ),
                },
                {
                  key: "charges",
                  label: "Charges",
                  align: "right",
                  render: (r) => eur(r.contributions),
                },
                {
                  key: "status",
                  label: "Déclaration",
                  render: (r) => (
                    <select
                      aria-label={`Déclaration ${r.month}`}
                      className={`native-select w-auto font-medium ${statusClass[statusTone(r.status)]}`}
                      disabled={busy}
                      value={r.status}
                      onChange={(e) => void update(r, e.target.value, r.rate)}
                    >
                      {["À préparer", "Déclaré", "Payé"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  ),
                },
                {
                  key: "expenses",
                  label: "Dépenses HT",
                  align: "right",
                  render: (r) => eur(r.costs),
                },
                {
                  key: "net",
                  label: "Bénéfice estimatif",
                  align: "right",
                  render: (r) => eur(r.net),
                },
              ]}
              foot={
                <tr className="bg-muted/60 font-semibold">
                  <td className="px-3 py-2">Total annuel</td>
                  <td className="px-3 py-2 text-right tabular">{eur(totals.billedHT)}</td>
                  <td className="px-3 py-2 text-right tabular">{eur(totals.collectedHT)}</td>
                  <td />
                  <td className="px-3 py-2 text-right tabular">{eur(totals.contributions)}</td>
                  <td />
                  <td className="px-3 py-2 text-right tabular">{eur(totals.costs)}</td>
                  <td className="px-3 py-2 text-right tabular">{eur(totals.net)}</td>
                </tr>
              }
            />
          </Panel>

          <Panel
            title="Pare-feu fiscal"
            subtitle={`Ce qu’il faut mettre de côté, calculé sur les encaissements ${year}`}
          >
            <DataTable
              rows={pare.lines}
              cols={[
                {
                  key: "label",
                  label: "Poste",
                  render: (l) => <span className="font-medium">{l.label}</span>,
                },
                { key: "basis", label: "Assiette", render: (l) => l.basis },
                {
                  key: "rate",
                  label: "Taux",
                  align: "right",
                  render: (l) => (l.rate === null ? "—" : pct(l.rate)),
                },
                { key: "amount", label: "À isoler", align: "right", render: (l) => eur(l.amount) },
                {
                  key: "note",
                  label: "Règle",
                  render: (l) => (
                    <span className="whitespace-normal text-xs text-muted-foreground">
                      {l.note}
                    </span>
                  ),
                },
              ]}
              foot={
                <>
                  <tr className="bg-muted/60 font-semibold">
                    <td className="px-3 py-2" colSpan={3}>
                      Total des réserves
                    </td>
                    <td className="px-3 py-2 text-right tabular">{eur(pare.totalReserves)}</td>
                    <td className="px-3 py-2 text-xs font-normal text-muted-foreground">
                      Non distribuable au dirigeant
                    </td>
                  </tr>
                  <tr className="bg-secondary font-semibold">
                    <td className="px-3 py-2" colSpan={3}>
                      Reste à vivre (solde bancaire {eur(bank.balance)})
                    </td>
                    <td
                      className={`px-3 py-2 text-right tabular ${pare.leftToLive > 0 ? "text-success" : "text-destructive"}`}
                    >
                      {eur(pare.leftToLive)}
                    </td>
                    <td className="px-3 py-2 text-xs font-normal text-muted-foreground">
                      {pare.leftToLive > 0
                        ? "Excédent disponible après réserves"
                        : "Vigilance : trésorerie sous le niveau des réserves"}
                    </td>
                  </tr>
                </>
              }
            />
          </Panel>

          <SettingsPanel key={company.id} company={company} />
          <p className="text-xs text-muted-foreground">
            Les encaissements sont saisis dans Impayés & relances. Statut renseigné par le dirigeant
            ; aucune déclaration transmise. Seuils et taux à confirmer avec votre comptable. Le
            bénéfice estimatif n’est ni le bénéfice comptable ni le reste à vivre, et ce calcul de
            cotisations ne remplace pas la paie d’une société.
          </p>
        </div>
      )}
    </>
  );
}
