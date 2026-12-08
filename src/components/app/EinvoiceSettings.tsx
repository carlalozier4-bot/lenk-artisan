import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileCheck2 } from "lucide-react";
import { activateEinvoice, listEinvoiceSubmissions } from "@/lib/einvoice.functions";
import { EINVOICE_CONSENT_TEXT, EINVOICE_CONSENT_VERSION } from "@/lib/einvoice-consent";
import { ENTERPRISE_SIZES, OPERATION_TYPES, companyBlockers, type EInvoiceCompany } from "@/lib/einvoice";
import { supportActivationMailto } from "@/lib/support";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "./ui";

const SIZE_LABEL: Record<(typeof ENTERPRISE_SIZES)[number], string> = {
  micro: "Micro-entreprise (moins de 10 salariés et 2 M€ de chiffre d’affaires ou de bilan au plus)",
  pme: "PME (moins de 250 salariés, 50 M€ de chiffre d’affaires ou 43 M€ de bilan au plus)",
  eti: "ETI (entreprise de taille intermédiaire)",
  ge: "Grande entreprise",
};
const OPERATION_LABEL: Record<(typeof OPERATION_TYPES)[number], string> = {
  services: "Prestations de services (main-d’œuvre, travaux)",
  goods: "Ventes de marchandises (fournitures seules)",
  mixed: "Les deux (fourniture et pose, cas fréquent en bâtiment)",
};
const dateFr = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });

/**
 * Paramètres : l'artisan autorise la facture électronique et renseigne une fois les informations demandées pour son inscription auprès de
 * l'administration. LENK OS fait le reste auprès de la plateforme agréée : il n'a jamais à s'y connecter.
 */
export function EinvoiceSettings({ company }: { company: Company }) {
  const list = useServerFn(listEinvoiceSubmissions), activate = useServerFn(activateEinvoice), qc = useQueryClient();
  const q = useQuery({ queryKey: ["einvoice", company.id], queryFn: () => list({ data: { companyId: company.id } }) });
  const [agreed, setAgreed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [size, setSize] = useState(""), [naf, setNaf] = useState(""), [op, setOp] = useState(""), [mail, setMail] = useState(company.email ?? "");
  const co: EInvoiceCompany = { name: company.name, siret: company.siret, tva_number: company.tva_number, address: company.address, email: company.email, tva_regime: company.tva_regime ?? null };
  const problems = companyBlockers(co), nafOk = /^\d{2}$/.test(naf), mailOk = /^\S+@\S+\.\S+$/.test(mail);
  const ready = agreed && Boolean(size) && Boolean(op) && nafOk && mailOk && problems.length === 0;
  async function run() {
    setBusy(true); setError("");
    try {
      await activate({ data: { companyId: company.id, accepted: true, version: EINVOICE_CONSENT_VERSION, enterpriseSize: size, nafCode: naf, typeOperation: op, email: mail } });
      await qc.invalidateQueries({ queryKey: ["einvoice", company.id] });
    } catch (e) { setError(e instanceof Error ? e.message : "Activation impossible"); } finally { setBusy(false); }
  }
  const d = q.data, done = Boolean(d?.activatedAt && d.dgfipActivatedAt), sandbox = d?.sandbox ? " · bac à sable" : "";
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
  const waiting = done && d?.sendableFrom && d.sendableFrom > today;
  return (
    <Panel title={`Facture électronique${sandbox}`} subtitle="Autorisation du dirigeant et inscription auprès de l’administration, faites une seule fois ici">
      <div className="space-y-3 p-5 text-sm sm:p-6">
        {q.isPending && <p role="status">Chargement…</p>}
        {d && !d.configured && <p className="text-muted-foreground">La plateforme de facture électronique n’est pas encore configurée sur ce service.</p>}
        {d?.configured && done && (
          <p className="flex items-start gap-2" role="status"><FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>{waiting
              ? <>Activation enregistrée le {dateFr(d.dgfipActivatedAt as string)}. L’inscription à l’annuaire est publiée dans la nuit : vous pourrez envoyer vos factures à partir du {dateFr(d.sendableFrom as string)} au matin.</>
              : <>Activation enregistrée le {dateFr(d.dgfipActivatedAt as string)}. Vous pouvez envoyer vos factures depuis « Factures » (menu « Envoyer et suivre cette facture »).</>}
              {d.sandbox ? " Mode essai : rien n’est réellement transmis." : ""}</span></p>
        )}
        {d?.configured && !done && (
          <>
            <p className="text-muted-foreground">Vous n’avez rien à faire chez la plateforme : renseignez ces informations une seule fois, LENK OS s’en charge. Après l’activation, l’envoi sera possible le lendemain matin.</p>
            <div className="max-h-48 space-y-2 overflow-y-auto rounded-md bg-muted/40 p-3 text-xs">{EINVOICE_CONSENT_TEXT.split("\n\n").map(t => <p key={t}>{t}</p>)}</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><Label htmlFor="ei-size">Taille de l’entreprise</Label>
                <select id="ei-size" className="native-select mt-2 w-full" value={size} onChange={e => setSize(e.target.value)}><option value="">Choisir…</option>{ENTERPRISE_SIZES.map(k => <option key={k} value={k}>{SIZE_LABEL[k]}</option>)}</select></div>
              <div><Label htmlFor="ei-naf">Code d’activité (NAF) : 2 chiffres</Label>
                <Input id="ei-naf" inputMode="numeric" maxLength={2} placeholder="45" className="mt-2" value={naf} onChange={e => setNaf(e.target.value.replace(/\D/g, ""))} />
                <p className="mt-1 text-xs text-muted-foreground">45 commerce et réparation d’automobiles et de motocycles (45.11Z pour la vente de voitures et véhicules légers). Voir votre avis SIRENE.</p></div>
              <div><Label htmlFor="ei-op">Nature de vos opérations</Label>
                <select id="ei-op" className="native-select mt-2 w-full" value={op} onChange={e => setOp(e.target.value)}><option value="">Choisir…</option>{OPERATION_TYPES.map(k => <option key={k} value={k}>{OPERATION_LABEL[k]}</option>)}</select></div>
              <div className="sm:col-span-2"><Label htmlFor="ei-mail">E-mail pour les avis de l’administration</Label>
                <Input id="ei-mail" type="email" className="mt-2" value={mail} onChange={e => setMail(e.target.value)} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Ces choix engagent vos déclarations : en cas de doute, vérifiez-les avec votre expert-comptable.</p>
            {problems.length > 0 && <ul className="list-disc pl-5 text-muted-foreground">{problems.map(b => <li key={b}>{b}</li>)}</ul>}
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={agreed} onChange={e => setAgreed(e.target.checked)} /><span>J’ai lu et j’accepte, au nom de {company.name} (SIRET {company.siret || "—"}).</span></label>
            {error && <div role="alert" className="space-y-2 rounded-md border border-destructive/50 bg-destructive/5 p-3">
              <p className="font-medium text-destructive">L’activation n’a pas pu aboutir.</p>
              <p className="text-xs text-muted-foreground">Contactez le support : il finalisera l’activation avec vous, vous n’avez rien à faire chez la plateforme.</p>
              <p className="break-words text-xs text-muted-foreground">Détail : {error}</p>
              {(() => { const href = supportActivationMailto(company, error); return href ? <Button asChild size="sm" variant="secondary"><a href={href}>Contacter le support</a></Button> : null; })()}
            </div>}
            <Button size="sm" disabled={busy || !ready} onClick={() => void run()}>{busy ? "Activation…" : "J’autorise la facture électronique"}</Button>
          </>
        )}
        <p className="text-xs text-muted-foreground">À savoir : entre professionnels, une facture ne part que si le client est joignable chez sa propre plateforme agréée. Sinon, envoyez-la par e-mail en PDF. Pour un particulier, la facture est seulement déclarée à l’administration.</p>
      </div>
    </Panel>
  );
}
