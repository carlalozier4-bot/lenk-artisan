import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { saveActivity } from "@/lib/btp.functions";
import { DIRIGEANT_PAY, DIRIGEANT_STATUS, legalKind } from "@/lib/company-status";
import { ALL_TRADES, TRADES } from "@/lib/trades";
import { CONTRACT_TYPES, type ContractType } from "@/lib/employee";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { PageHeader, Panel } from "./ui";
import { LockedSaveButton } from "./ProfileLockActions";

/** Métiers exercés + (société) statut du dirigeant et rémunération prévue. Sert à l'écran bloquant d'inscription et à Paramètres. */
type NewEmployee = { firstName: string; lastName: string; jobTitle: string; hireDate: string; contractType: ContractType | "" };
const blankEmployee = (): NewEmployee => ({ firstName: "", lastName: "", jobTitle: "", hireDate: "", contractType: "" });
export function ActivityForm({ company, confirmed }: { company: Company; confirmed: boolean }) {
  const save = useServerFn(saveActivity), qc = useQueryClient();
  const societe = legalKind(company.legal_form) === "societe", locked = Boolean(company.profile_locked_at);
  const [trades, setTrades] = useState<string[]>(confirmed ? company.trade_keys ?? [] : []);
  const [status, setStatus] = useState(company.dirigeant_status === "exploitant" ? "" : company.dirigeant_status ?? ""), [pay, setPay] = useState(company.dirigeant_pay ?? "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState(false);
  const micro = String(company.tax_regime ?? "").startsWith("micro");
  const [microAct, setMicroAct] = useState(company.micro_activity ?? ""), [share, setShare] = useState(company.micro_services_share === null || company.micro_services_share === undefined ? "" : String(company.micro_services_share));
  const [hasEmp, setHasEmp] = useState<boolean | null>(company.has_employees ?? null), [emps, setEmps] = useState<NewEmployee[]>([blankEmployee()]);
  const setCount = (n: number) => setEmps((l) => Array.from({ length: Math.max(1, Math.min(30, n || 1)) }, (_, i) => l[i] ?? blankEmployee()));
  const setEmp = (i: number, k: keyof NewEmployee, v: string) => { setOk(false); setEmps((l) => l.map((e, j) => (j === i ? { ...e, [k]: v } : e))); };
  const all = trades.includes(ALL_TRADES);
  const toggle = (k: string) => { setOk(false); setTrades((t) => k === ALL_TRADES ? (t.includes(ALL_TRADES) ? [] : [ALL_TRADES]) : t.includes(k) ? t.filter((x) => x !== k) : [...t.filter((x) => x !== ALL_TRADES), k]); };
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(""); setOk(false);
    if (!trades.length) { setError("Cochez au moins une activité, ou « toutes activités »."); return; }
    if (societe && !status) { setError("Indiquez le statut de votre dirigeant."); return; }
    if (societe && !pay) { setError("Indiquez comment le dirigeant est rémunéré."); return; }
    if (micro && !microAct) { setError("Indiquez la nature de votre activité (services, vente ou mixte)."); return; }
    if (micro && microAct === "mixte" && (share === "" || Number(share) < 0 || Number(share) > 100)) { setError("Activité mixte : indiquez la part de prestations de services, entre 0 et 100 %."); return; }
    if (hasEmp === null) { setError("Indiquez si vous employez des salariés."); return; }
    const list = hasEmp && !confirmed ? emps : [];
    if (hasEmp && !confirmed && list.some((x) => !x.firstName.trim() || !x.lastName.trim())) { setError("Renseignez le prénom et le nom de chaque salarié."); return; }
    setBusy(true);
    try { await save({ data: { micro_activity: (micro ? microAct : "") as "services", micro_services_share: micro && microAct === "mixte" ? Number(share) : null, has_employees: hasEmp, employees: list.map((x) => ({ firstName: x.firstName, lastName: x.lastName, jobTitle: x.jobTitle, hireDate: x.hireDate || null, contractType: x.contractType || null })), trades, dirigeant_status: (societe ? status : "exploitant") as "tns", dirigeant_pay: (societe ? pay : "") as "remuneration" } }); await qc.invalidateQueries({ queryKey: ["company"] }); setOk(true); }
    catch (err) { setError(err instanceof Error ? err.message : "Enregistrement impossible."); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-5 p-5">
      <fieldset disabled={locked} className="contents space-y-5">
      <fieldset><legend className="text-sm font-medium">Quelle(s) activité(s) exerce votre entreprise ? <span className="text-destructive">*</span></legend>
        <p className="mb-2 text-xs text-muted-foreground">Vous pourrez changer ce choix à tout moment dans Paramètres.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 rounded-md border p-2 text-sm sm:col-span-2"><input type="checkbox" checked={all} onChange={() => toggle(ALL_TRADES)} /><span><strong>Plusieurs créations / toutes activités</strong></span></label>
          {TRADES.map((t) => <label key={t.key} className={`flex items-center gap-2 rounded-md border p-2 text-sm ${all ? "opacity-50" : ""}`}><input type="checkbox" disabled={all} checked={trades.includes(t.key)} onChange={() => toggle(t.key)} />{t.label}</label>)}
        </div></fieldset>
      {societe && <>
        <fieldset><legend className="text-sm font-medium">Statut de votre dirigeant <span className="text-destructive">*</span></legend>
          <p className="mb-2 text-xs text-muted-foreground">Il détermine la paie, les cotisations et la façon de vous rémunérer. En cas de doute, demandez à votre expert-comptable.</p>
          <div className="space-y-2">{DIRIGEANT_STATUS.map((s) => <label key={s.value} className="flex items-start gap-2 rounded-md border p-2 text-sm"><input type="radio" name="dir-status" className="mt-1" checked={status === s.value} onChange={() => { setStatus(s.value); setOk(false); }} /><span>{s.label}<span className="block text-xs text-muted-foreground">{s.hint}</span></span></label>)}</div></fieldset>
        <fieldset><legend className="text-sm font-medium">Comment le dirigeant est-il rémunéré ? <span className="text-destructive">*</span></legend>
          <p className="mb-2 text-xs text-muted-foreground">Les dividendes ne sont pas un salaire : ils supposent un bénéfice et une décision de l’assemblée, et suivent d’autres règles fiscales et sociales.</p>
          <div className="grid gap-2 sm:grid-cols-2">{DIRIGEANT_PAY.map((p) => <label key={p.value} className="flex items-center gap-2 rounded-md border p-2 text-sm"><input type="radio" name="dir-pay" checked={pay === p.value} onChange={() => { setPay(p.value); setOk(false); }} />{p.label}</label>)}</div></fieldset>
      </>}
      {micro && <fieldset><legend className="text-sm font-medium">Nature de votre activité <span className="text-destructive">*</span></legend>
        <p className="mb-2 text-xs text-muted-foreground">Elle détermine le plafond de chiffre d’affaires suivi : 83 600 € pour les prestations de services, 203 100 € pour la vente de marchandises. Vendre ce que vous fabriquez (bougies, savons, bijoux…) est de la vente de marchandises ; animer des ateliers ou réaliser une prestation sur mesure est une prestation de services. En cas de doute, demandez à votre expert-comptable ou à l'URSSAF.</p>
        <div className="space-y-2">{([["vente", "Vente de marchandises (je vends ce que je fabrique)"], ["services", "Prestations de services (ateliers, cours, personnalisation, réparation…)"], ["mixte", "Mixte : vente de mes créations et prestations (ateliers, sur mesure…)"]] as const).map(([v, l]) => <label key={v} className="flex items-center gap-2 rounded-md border p-2 text-sm"><input type="radio" name="micro-act" checked={microAct === v} onChange={() => { setMicroAct(v); setOk(false); }} />{l}</label>)}</div>
        {microAct === "mixte" && <label className="mt-2 flex items-center gap-2 text-sm">Part estimée de votre CA en prestations de services (%)<input type="number" min={0} max={100} className="native-select w-24" value={share} onChange={(e) => { setShare(e.target.value); setOk(false); }} /></label>}
      </fieldset>}
      <fieldset><legend className="text-sm font-medium">Employez-vous des salariés ? <span className="text-destructive">*</span></legend>
        <p className="mb-2 text-xs text-muted-foreground">{societe ? "Le dirigeant d’une société ne compte pas ici s’il n’a pas de contrat de travail distinct. " : "Vous seul, sans salarié : répondez non. "}Si vous répondez non, Paie, Pointages, Salariés et Équipe sont masqués ; vous pourrez les rouvrir dans Paramètres à votre première embauche.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex items-center gap-2 rounded-md border p-2 text-sm"><input type="radio" name="has-emp" checked={hasEmp === true} onChange={() => { setHasEmp(true); setOk(false); }} />Oui, j’ai des salariés</label>
          <label className="flex items-center gap-2 rounded-md border p-2 text-sm"><input type="radio" name="has-emp" checked={hasEmp === false} onChange={() => { setHasEmp(false); setOk(false); }} />Non, aucun salarié</label>
        </div>
        {hasEmp && !confirmed && <div className="mt-3 space-y-3">
          <label className="flex items-center gap-2 text-sm">Combien de salariés ?<input type="number" min={1} max={30} className="native-select w-20" value={emps.length} onChange={(e) => setCount(Number(e.target.value))} /></label>
          <p className="text-xs text-muted-foreground">Leurs fiches seront créées pour vous. Le salaire, le numéro de sécurité sociale et les autres informations se saisissent ensuite dans Salariés (données sensibles). Pour un CDD, ajoutez la date de fin dans la fiche.</p>
          {emps.map((x, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-3 sm:grid-cols-5">
              <input aria-label={`Prénom du salarié ${i + 1}`} placeholder="Prénom" className="native-select" value={x.firstName} onChange={(e) => setEmp(i, "firstName", e.target.value)} />
              <input aria-label={`Nom du salarié ${i + 1}`} placeholder="Nom" className="native-select" value={x.lastName} onChange={(e) => setEmp(i, "lastName", e.target.value)} />
              <input aria-label={`Poste du salarié ${i + 1}`} placeholder="Poste (ex. Assistante d'atelier, Préparatrice de commandes)" className="native-select" value={x.jobTitle} onChange={(e) => setEmp(i, "jobTitle", e.target.value)} />
              <input aria-label={`Date d’entrée du salarié ${i + 1}`} type="date" className="native-select" value={x.hireDate} onChange={(e) => setEmp(i, "hireDate", e.target.value)} />
              <select aria-label={`Contrat du salarié ${i + 1}`} className="native-select" value={x.contractType} onChange={(e) => setEmp(i, "contractType", e.target.value)}><option value="">Contrat…</option>{CONTRACT_TYPES.map((c) => <option key={c}>{c}</option>)}</select>
            </div>
          ))}
        </div>}
        {hasEmp && confirmed && <p className="mt-2 text-xs text-muted-foreground">Vos salariés se gèrent dans Salariés (dossiers RH).</p>}
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {ok && <p role="status" className="text-sm text-primary">Enregistré.</p>}
      </fieldset>
      {locked ? <LockedSaveButton company={company} /> : <Button type="submit" disabled={busy}>{busy ? "Enregistrement…" : confirmed ? "Enregistrer" : "Continuer"}</Button>}
    </form>
  );
}

/** Écran bloquant : tant que les métiers (et le statut du dirigeant d'une société) ne sont pas renseignés, aucun module n'est accessible. */
export function ActivityGate({ company }: { company: Company }) {
  return (
    <>
      <PageHeader pole={company.name} title="Dernière étape : votre activité" description="Quelques réponses obligatoires pour que le logiciel soit réglé sur votre métier et votre statut." />
      <Panel title="Métiers et statut du dirigeant" subtitle="À renseigner une seule fois, modifiable ensuite dans Paramètres"><ActivityForm company={company} confirmed={false} /></Panel>
    </>
  );
}
