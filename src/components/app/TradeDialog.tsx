import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TRADES } from "@/lib/trades";
import { DECENNALE_CHOICES, PRICING_UNITS, VAT_CHOICES, achievedMargin, budgetTotal, defaultsForTrade, regimeKind, suggestedSellRate, tradeErrors, tradeWarnings, unitShort, visibleFields, type TradeProfile } from "@/lib/trade-profile";
import { eur } from "@/lib/fmt";

type Row = Record<string, unknown>;
type CompanyLike = { tax_regime?: string | null; tva_regime?: string | null; urssaf_rate?: number | null };
type Draft = Record<"name" | "code" | "description" | "notes" | "qualification" | "revenueAccount" | "tradeKey" | "pricingUnit" | "microCategory" | "decennaleCovered" | "vatRate" | "leadEmployeeId" | "sellRateHt" | "costRateHt" | "overheadPct" | "targetMarginPct" | "budgetHt" | "budgetMaterialsHt" | "budgetLabourHt" | "budgetSubcontractHt" | "budgetHours" | "revenueTargetHt" | "subcontractSharePct" | "suppliesSharePct", string> & { reverseCharge: boolean };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const numStr = (v: unknown) => (Number(v) > 0 ? String(v) : "");
function fromRow(r: Row | undefined, micro: boolean): Draft {
  return {
    name: str(r?.["name"]), code: str(r?.["code"]), description: str(r?.["description"]), notes: str(r?.["notes"]), qualification: str(r?.["qualification"]), revenueAccount: str(r?.["revenue_account"]),
    tradeKey: str(r?.["trade_key"]), pricingUnit: str(r?.["pricing_unit"]) || "heure", microCategory: str(r?.["micro_category"]) || (micro ? "services" : ""), decennaleCovered: str(r?.["decennale_covered"]) || "a_verifier",
    vatRate: str(r?.["vat_rate"]), leadEmployeeId: str(r?.["lead_employee_id"]),
    sellRateHt: numStr(r?.["sell_rate_ht"]), costRateHt: numStr(r?.["cost_rate_ht"]), overheadPct: numStr(r?.["overhead_pct"]), targetMarginPct: numStr(r?.["target_margin_pct"]),
    budgetHt: numStr(r?.["budget_ht"]), budgetMaterialsHt: numStr(r?.["budget_materials_ht"]), budgetLabourHt: numStr(r?.["budget_labour_ht"]), budgetSubcontractHt: numStr(r?.["budget_subcontract_ht"]),
    budgetHours: numStr(r?.["budget_hours"]), revenueTargetHt: numStr(r?.["revenue_target_ht"]), subcontractSharePct: numStr(r?.["subcontract_share_pct"]), suppliesSharePct: numStr(r?.["supplies_share_pct"]),
    reverseCharge: Boolean(r?.["reverse_charge"]),
  };
}
const n = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));
export function toProfile(d: Draft): TradeProfile {
  return {
    tradeKey: d.tradeKey, name: d.name, code: d.code, description: d.description, notes: d.notes, pricingUnit: d.pricingUnit as TradeProfile["pricingUnit"],
    sellRateHt: n(d.sellRateHt), costRateHt: n(d.costRateHt), overheadPct: n(d.overheadPct), targetMarginPct: n(d.targetMarginPct),
    budgetHt: n(d.budgetHt), budgetMaterialsHt: n(d.budgetMaterialsHt), budgetLabourHt: n(d.budgetLabourHt), budgetSubcontractHt: n(d.budgetSubcontractHt), budgetHours: n(d.budgetHours), revenueTargetHt: n(d.revenueTargetHt),
    vatRate: d.vatRate === "" ? null : Number(d.vatRate), reverseCharge: d.reverseCharge, subcontractSharePct: n(d.subcontractSharePct), suppliesSharePct: n(d.suppliesSharePct),
    microCategory: d.microCategory as TradeProfile["microCategory"], decennaleCovered: d.decennaleCovered as TradeProfile["decennaleCovered"], qualification: d.qualification, revenueAccount: d.revenueAccount, leadEmployeeId: d.leadEmployeeId || null,
  };
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <fieldset className="space-y-3 rounded-lg border p-3"><legend className="px-1 text-sm font-semibold">{title}</legend>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}{children}</fieldset>;
}

/** Création / modification d'un corps d'état : les champs et les contrôles s'adaptent au statut de l'entreprise (micro, EI au réel, société) et à son régime de TVA. */
export function TradeDialog({ company, initial, employees, busy, error, onClose, onSave }: {
  company: CompanyLike; initial: Row | undefined; employees: Array<{ id: string; name: string }>; busy: boolean; error: string; onClose: () => void; onSave: (p: TradeProfile) => void;
}) {
  const kind = regimeKind(company.tax_regime), micro = kind === "micro", franchise = company.tva_regime === "franchise", show = visibleFields(kind, franchise);
  const [d, setD] = useState<Draft>(() => fromRow(initial, micro)), [localError, setLocalError] = useState("");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const p = useMemo(() => toProfile(d), [d]);
  const unit = unitShort(d.pricingUnit), overhead = micro ? 0 : p.overheadPct;
  const suggested = suggestedSellRate(p.costRateHt, overhead, p.targetMarginPct), achieved = achievedMargin(p.sellRateHt, p.costRateHt, overhead);
  const social = micro && company.urssaf_rate ? Number(company.urssaf_rate) : 0;
  const warnings = tradeWarnings(kind, p), total = budgetTotal(p), detail = p.budgetMaterialsHt + p.budgetLabourHt + p.budgetSubcontractHt > 0;
  const field = (k: keyof Draft, label: string, props: { suffix?: string; step?: string; max?: number; hint?: string; disabled?: boolean } = {}) => (
    <div><Label htmlFor={`t-${k}`}>{label}{props.suffix ? ` (${props.suffix})` : ""}</Label>
      <Input id={`t-${k}`} type="number" inputMode="decimal" min="0" max={props.max} step={props.step ?? "0.01"} disabled={props.disabled} value={String(d[k])} onChange={(e) => set(k, e.target.value as never)} />
      {props.hint && <p className="mt-1 text-xs text-muted-foreground">{props.hint}</p>}</div>
  );
  function pick(key: string) {
    const def = defaultsForTrade(key);
    setD((x) => ({ ...x, tradeKey: key, ...(key && !x.name.trim() ? { name: def.name ?? x.name } : {}), ...(key && !initial ? { pricingUnit: def.pricingUnit ?? x.pricingUnit } : {}) }));
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs = tradeErrors(kind, franchise, p);
    if (errs.length) { setLocalError(errs[0]!); return; }
    setLocalError(""); onSave(p);
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{initial ? "Modifier le corps d’état" : "Nouveau corps d’état"}</DialogTitle>
          <DialogDescription>{micro ? "Micro-entreprise : pas de frais généraux à répartir ; vos cotisations se calculent sur le chiffre d’affaires." : kind === "ei" ? "Entreprise individuelle au réel : renseignez vos frais généraux et votre compte de produits." : "Société : renseignez vos frais généraux, votre marge cible et votre compte de produits."}{franchise ? " TVA : franchise en base, aucun taux à indiquer." : ""}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <Section title="Identité du corps d’état">
            <div><Label htmlFor="t-key">Métier (catalogue)</Label>
              <select id="t-key" className="native-select w-full" value={d.tradeKey} onChange={(e) => pick(e.target.value)}>
                <option value="">Autre / personnalisé</option>{TRADES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select></div>
            <div><Label htmlFor="t-name">Nom du corps d’état</Label><Input id="t-name" required maxLength={80} value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex. Plomberie salle de bain" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="t-code">Code (facultatif)</Label><Input id="t-code" maxLength={20} value={d.code} onChange={(e) => set("code", e.target.value)} /></div>
              <div><Label htmlFor="t-qual">Qualification / label (facultatif)</Label><Input id="t-qual" maxLength={120} value={d.qualification} onChange={(e) => set("qualification", e.target.value)} placeholder="Ex. Qualibat 4111, RGE, Qualifelec" /></div>
            </div>
            <div><Label htmlFor="t-desc">Travaux couverts (facultatif)</Label><Input id="t-desc" maxLength={500} value={d.description} onChange={(e) => set("description", e.target.value)} placeholder="Ex. Pose de sanitaires, alimentation, évacuation" /></div>
            {employees.length > 0 && <div><Label htmlFor="t-lead">Responsable du corps d’état (facultatif)</Label>
              <select id="t-lead" className="native-select w-full" value={d.leadEmployeeId} onChange={(e) => set("leadEmployeeId", e.target.value)}><option value="">Aucun</option>{employees.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>}
          </Section>

          <Section title="Tarification" hint="Sert de référence pour vos devis et pour comparer la marge réelle à votre objectif.">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="t-unit">Vendu à l’</Label>
                <select id="t-unit" className="native-select w-full" value={d.pricingUnit} onChange={(e) => set("pricingUnit", e.target.value)}>{PRICING_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select></div>
              {field("sellRateHt", `Prix de vente HT par ${unit}`, { suffix: "€" })}
              {field("costRateHt", `Coût de revient par ${unit}`, { suffix: "€", hint: "Main-d’œuvre, matériaux et sous-traitance, hors frais généraux." })}
              {show.overhead && field("overheadPct", "Frais généraux", { suffix: "% du coût", max: 200, step: "0.1", hint: "Loyer, assurances, véhicules, administratif…" })}
              {field("targetMarginPct", "Taux de marque visé", { suffix: "% du prix de vente", max: 99.9, step: "0.1" })}
            </div>
            {(suggested !== null || achieved !== null) && (
              <p role="status" className="rounded-md bg-muted/50 p-2 text-sm">
                {suggested !== null && <span className="block">Prix de vente conseillé pour atteindre {p.targetMarginPct} % : <strong>{eur(suggested)} HT / {unit}</strong>.</span>}
                {achieved !== null && <span className="block">Avec votre prix actuel : taux de marque de <strong>{achieved.toLocaleString("fr-FR")} %</strong>{micro && social > 0 && p.sellRateHt > 0 ? <> ; après cotisations estimées à {social.toLocaleString("fr-FR")} %, il reste <strong>{eur(p.sellRateHt * (1 - social / 100) - p.costRateHt)}</strong> par {unit}</> : null}.</span>}
              </p>
            )}
          </Section>

          <Section title="Budget et objectifs" hint="Le détail remplace le total saisi : le budget suivi est la somme des trois lignes.">
            <div className="grid gap-3 sm:grid-cols-2">
              {field("budgetMaterialsHt", "Matériaux et fournitures", { suffix: "€ HT" })}
              {field("budgetLabourHt", "Main-d’œuvre", { suffix: "€ HT" })}
              {field("budgetSubcontractHt", "Sous-traitance", { suffix: "€ HT" })}
              {field("budgetHours", "Heures de main-d’œuvre prévues", { suffix: "h", step: "0.5" })}
              {!detail && field("budgetHt", "Budget de coûts total", { suffix: "€ HT", hint: "Si vous ne détaillez pas." })}
              {field("revenueTargetHt", "Chiffre d’affaires visé sur l’année", { suffix: "€ HT" })}
            </div>
            <p className="text-sm">Budget de coûts suivi : <strong>{eur(total)}</strong></p>
            {field("subcontractSharePct", "Part confiée à des sous-traitants", { suffix: "%", max: 100, step: "1" })}
          </Section>

          <Section title="Fiscalité et TVA">
            {show.microCategory && (
              <div><Label htmlFor="t-mc">Nature de l’activité (micro-entreprise)</Label>
                <select id="t-mc" className="native-select w-full" value={d.microCategory} onChange={(e) => set("microCategory", e.target.value)}>
                  <option value="services">Prestations de services (travaux, pose, main-d’œuvre)</option><option value="vente">Vente de marchandises (fournitures vendues seules)</option>
                </select>
                <p className="mt-1 text-xs text-muted-foreground">Détermine le taux de cotisations et le plafond de chiffre d’affaires applicables. En cas de doute, demandez à votre expert-comptable.</p></div>
            )}
            {field("suppliesSharePct", "Part de fournitures dans le prix facturé", { suffix: "%", max: 100, step: "1", hint: "Utile pour séparer main-d’œuvre et matériaux sur vos devis et factures." })}
            {show.vat && (
              <div><Label htmlFor="t-vat">Taux de TVA appliqué à ce corps d’état</Label>
                <select id="t-vat" className="native-select w-full" disabled={d.reverseCharge} value={d.reverseCharge ? "" : d.vatRate} onChange={(e) => set("vatRate", e.target.value)}>{VAT_CHOICES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
                <p className="mt-1 text-xs text-muted-foreground">Les taux réduits dépendent de la nature des travaux et de l’âge du logement : vérifiez les conditions avant de les appliquer.</p></div>
            )}
            {show.reverseCharge && (
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={d.reverseCharge} onChange={(e) => setD((x) => ({ ...x, reverseCharge: e.target.checked, vatRate: e.target.checked ? "" : x.vatRate }))} />
                <span>Je réalise ce corps d’état en tant que sous-traitant d’une autre entreprise : facturation en autoliquidation de la TVA (la TVA est alors due par l’entreprise principale).</span></label>
            )}
            {show.revenueAccount && (
              <div><Label htmlFor="t-acc">Compte de produits (facultatif)</Label><Input id="t-acc" inputMode="numeric" maxLength={8} value={d.revenueAccount} onChange={(e) => set("revenueAccount", e.target.value.replace(/\D/g, ""))} placeholder="Ex. 706000" />
                <p className="mt-1 text-xs text-muted-foreground">Compte de classe 7 utilisé pour ce corps d’état dans votre comptabilité.</p></div>
            )}
          </Section>

          <Section title="Assurance">
            <div><Label htmlFor="t-dec">Cette activité est-elle garantie par votre assurance décennale ?</Label>
              <select id="t-dec" className="native-select w-full" value={d.decennaleCovered} onChange={(e) => set("decennaleCovered", e.target.value)}>{DECENNALE_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></div>
          </Section>

          <div><Label htmlFor="t-notes">Notes (facultatif)</Label><Input id="t-notes" maxLength={500} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></div>

          {warnings.length > 0 && <ul role="status" className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          {(localError || error) && <p role="alert" className="text-destructive">{localError || error}</p>}
          <Button disabled={busy} type="submit"><Save />{busy ? "Enregistrement…" : "Enregistrer"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
