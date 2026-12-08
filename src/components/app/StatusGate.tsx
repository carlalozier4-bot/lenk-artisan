import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { saveCompanyStatus } from "@/lib/btp.functions";
import { LEGAL_FORMS, PERIODICITIES, statusError, taxRegimesFor } from "@/lib/company-status";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PageHeader, Panel } from "./ui";
import { LockedSaveButton } from "./ProfileLockActions";

type Regime = "micro_acre" | "micro_classique" | "societe_is" | "ei_reel";
type Per = "mensuelle" | "trimestrielle" | "annuelle_simplifiee";
const HELP: Record<string, string> = {
  micro: "Micro-entreprise : livre de comptes simplifié et registre des achats.",
  ei: "Entreprise individuelle au réel : comptabilité complète avec export FEC.",
  societe: "Société : comptabilité complète avec export FEC.",
};

/** Formulaire du statut (forme juridique, régime fiscal, TVA, périodicité, jour limite de dépôt). Aucune valeur par défaut. */
export function StatusForm({ company, confirmed }: { company: Company; confirmed: boolean }) {
  const locked = Boolean(company.profile_locked_at);
  const save = useServerFn(saveCompanyStatus), qc = useQueryClient();
  const [legal, setLegal] = useState(LEGAL_FORMS.some((f) => f.value === company.legal_form) ? company.legal_form : "");
  const [tax, setTax] = useState(confirmed ? company.tax_regime : ""), [tva, setTva] = useState(confirmed ? company.tva_regime : "");
  const [per, setPer] = useState(company.tva_periodicity ?? ""), [since, setSince] = useState(company.tva_regime_since ?? "");
  const [day, setDay] = useState(company.tva_due_day ? String(company.tva_due_day) : "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState(false);
  const opts = taxRegimesFor(legal), taxValue = opts.some((o) => o.value === tax) ? tax : opts.length === 1 ? opts[0]!.value : "";
  const kind = LEGAL_FORMS.find((f) => f.value === legal)?.kind;
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setOk(false);
    const problem = statusError({ legal_form: legal, tax_regime: taxValue, tva_regime: tva, tva_periodicity: per || null });
    if (problem) { setError(problem); return; }
    const d = day.trim() === "" ? null : Number(day);
    if (d !== null && (!Number.isInteger(d) || d < 1 || d > 31)) { setError("Le jour limite doit être compris entre 1 et 31."); return; }
    setBusy(true);
    try {
      await save({ data: { legal_form: legal, tax_regime: taxValue as Regime, tva_regime: tva as "franchise" | "reel", tva_periodicity: tva === "reel" ? (per as Per) : null, tva_regime_since: since || null, tva_due_day: d } });
      await qc.invalidateQueries({ queryKey: ["company"] }); setOk(true);
    } catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2">
      <fieldset disabled={locked} className="contents">
      <div><Label htmlFor="g-legal">Statut juridique</Label><select id="g-legal" required className="native-select mt-2 w-full" value={legal} onChange={(e) => { setLegal(e.target.value); setTax(""); }}><option value="">Choisir mon statut…</option>{LEGAL_FORMS.map((f) => <option key={f.value}>{f.value}</option>)}</select></div>
      <div><Label htmlFor="g-tax">Régime fiscal</Label><select id="g-tax" required className="native-select mt-2 w-full" value={taxValue} onChange={(e) => setTax(e.target.value)} disabled={!legal}><option value="">Choisir…</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
      <div><Label htmlFor="g-tva">Régime de TVA</Label><select id="g-tva" required className="native-select mt-2 w-full" value={tva} onChange={(e) => setTva(e.target.value)}><option value="">Choisir…</option><option value="franchise">Franchise en base — art. 293 B</option><option value="reel">Assujetti à la TVA (réel)</option></select></div>
      {tva === "reel" && <div><Label htmlFor="g-per">Périodicité de la déclaration de TVA</Label><select id="g-per" required className="native-select mt-2 w-full" value={per} onChange={(e) => setPer(e.target.value)}><option value="">Choisir…</option>{PERIODICITIES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></div>}
      {tva === "reel" && per !== "annuelle_simplifiee" && <div><Label htmlFor="g-day">Jour limite de dépôt de la TVA (du mois suivant)</Label><input id="g-day" inputMode="numeric" className="native-select mt-2 w-full" placeholder="ex. 19" value={day} onChange={(e) => setDay(e.target.value)} /><p className="mt-2 text-xs text-muted-foreground">Indiqué dans votre espace professionnel (agenda fiscal). Sert au compte à rebours.</p></div>}
      <div><Label htmlFor="g-since">Régime de TVA appliqué depuis le (facultatif)</Label><input id="g-since" type="date" className="native-select mt-2 w-full" value={since} onChange={(e) => setSince(e.target.value)} /></div>
      <div className="text-sm text-muted-foreground sm:col-span-2">{kind ? HELP[kind] : "Votre statut détermine le type de comptabilité proposé."}</div>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      {ok && <p role="status" className="text-sm text-primary sm:col-span-2">Statut enregistré.</p>}
      </fieldset>
      <div className="sm:col-span-2">{locked ? <LockedSaveButton company={company} /> : <Button type="submit" disabled={busy}>{busy ? "Enregistrement…" : confirmed ? "Enregistrer le statut" : "Confirmer mon statut"}</Button>}</div>
    </form>
  );
}

/** Écran bloquant : tant que le statut n'est pas confirmé, aucun module n'est accessible. */
export function StatusGate({ company }: { company: Company }) {
  return (
    <>
      <PageHeader pole={company.name} title="Confirmez le statut de votre entreprise" description="Étape obligatoire : ces choix configurent votre comptabilité et votre TVA." />
      <Panel title="Statut juridique, fiscalité et TVA" subtitle="À renseigner une seule fois, modifiable ensuite dans Paramètres"><StatusForm company={company} confirmed={false} /></Panel>
    </>
  );
}
