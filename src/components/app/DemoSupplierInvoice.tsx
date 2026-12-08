import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, FileText, Loader2, ScanLine, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Démonstration (données fictives) de la lecture d'une facture fournisseur par l'IA : rien n'est envoyé ni enregistré. */
const LINES = [
  { d: "Parure draps lit double 160 × 200, percale", q: 12, u: "u", pu: 38.5, family: "Linge de lit" },
  { d: "Serviette de bain grand format 100 × 150", q: 24, u: "u", pu: 11.9, family: "Linge de bain" },
  { d: "Gel douche & shampoing bio, flacon 30 ml", q: 200, u: "u", pu: 0.62, family: "Produits d'accueil" },
  { d: "Shampooing carrosserie concentré, bidon 5 L", q: 4, u: "u", pu: 18.4, family: "Produits d'entretien" },
] as const;
const HT = LINES.reduce((n, l) => n + l.q * l.pu, 0);
const TVA = Math.round(HT * 20) / 100;
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const STEPS = ["Lecture du document", "Identification du fournisseur", "Extraction des lignes d'articles", "Contrôle des totaux et de la TVA", "Classement dans votre logiciel"];
const FIELDS: [string, string][] = [["Fournisseur", "Négoce Bâtiment Martin"], ["N° de facture", "FA-2026-04817"], ["Date", "12/11/2026"], ["Total HT", eur(HT)], ["TVA 20 %", eur(TVA)], ["Total TTC", eur(HT + TVA)]];

type Phase = "idle" | "scan" | "fill" | "done";
export function DemoSupplierInvoice() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState(0);
  const [lines, setLines] = useState(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  function start() {
    timers.current.forEach(clearTimeout); timers.current = [];
    setPhase("scan"); setStep(0); setFields(0); setLines(0);
    STEPS.forEach((_, i) => later(() => setStep(i + 1), 700 * (i + 1)));
    later(() => setPhase("fill"), 700 * STEPS.length + 200);
    FIELDS.forEach((_, i) => later(() => setFields(i + 1), 700 * STEPS.length + 400 + i * 260));
    LINES.forEach((_, i) => later(() => setLines(i + 1), 700 * STEPS.length + 400 + FIELDS.length * 260 + i * 320));
    later(() => setPhase("done"), 700 * STEPS.length + 600 + FIELDS.length * 260 + LINES.length * 320);
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Facturation & trésorerie</p>
        <h1 className="text-2xl font-semibold">Dépenses & lecture IA</h1>
        <p className="mt-1 text-sm text-muted-foreground">Déposez la facture d'un fournisseur : LENK OS la lit, remplit les champs et range chaque article au bon endroit. Démonstration avec une facture fictive.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-4 shadow-card">
          <div className="mb-3 flex items-center justify-between text-sm"><span className="flex items-center gap-2 font-medium"><FileText className="h-4 w-4" />Facture fournisseur reçue</span><span className="text-xs text-muted-foreground">fictive</span></div>
          <div className="relative overflow-hidden rounded-md border bg-white p-5 text-[11px] leading-relaxed text-neutral-700">
            {phase === "scan" && <div className="demo-scanline" aria-hidden />}
            <div className="flex justify-between"><div><strong className="text-sm text-neutral-900">Négoce Bâtiment Martin</strong><br />12 zone artisanale · 00000 Ville<br />SIRET 000 000 000 00000</div><div className="text-right"><strong>FACTURE FA-2026-04817</strong><br />Date : 12/11/2026</div></div>
            <table className="mt-5 w-full"><thead><tr className="border-b text-left"><th className="py-1">Désignation</th><th>Qté</th><th>PU HT</th><th className="text-right">Total HT</th></tr></thead><tbody>{LINES.map((l) => <tr key={l.d} className="border-b border-neutral-100"><td className="py-1">{l.d}</td><td>{l.q} {l.u}</td><td>{eur(l.pu)}</td><td className="text-right">{eur(l.q * l.pu)}</td></tr>)}</tbody></table>
            <div className="mt-3 text-right">Total HT {eur(HT)}<br />TVA 20 % {eur(TVA)}<br /><strong className="text-neutral-900">Total TTC {eur(HT + TVA)}</strong></div>
          </div>
          <Button className="mt-4 w-full" onClick={start} disabled={phase === "scan" || phase === "fill"}>
            {phase === "scan" || phase === "fill" ? <><Loader2 className="animate-spin" />Lecture en cours…</> : phase === "done" ? <><ScanLine />Relire la facture</> : <><Sparkles />Lire la facture avec l'IA</>}
          </Button>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-card">
          <div className="mb-3 flex items-center gap-2 text-sm font-medium"><Sparkles className="h-4 w-4 text-primary" />Analyse de l'IA</div>
          {phase === "idle" && <p className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">Cliquez sur « Lire la facture avec l'IA » : l'analyse démarre, les champs se remplissent seuls.</p>}
          {phase !== "idle" && (
            <>
              <ol className="space-y-1.5 text-sm">{STEPS.map((s, i) => <li key={s} className={`flex items-center gap-2 ${step > i ? "" : "text-muted-foreground"}`}>{step > i ? <Check className="h-4 w-4 text-primary" /> : step === i && phase === "scan" ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="h-4 w-4" />}{s}</li>)}</ol>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">{FIELDS.slice(0, fields).map(([k, v]) => <div key={k} className="demo-pop rounded-md border bg-background p-2"><dt className="text-[11px] text-muted-foreground">{k}</dt><dd className="font-medium tabular">{v}</dd></div>)}</dl>
              {lines > 0 && <table className="mt-4 w-full text-xs"><thead><tr className="border-b text-left text-muted-foreground"><th className="py-1">Article</th><th>Qté</th><th>Famille</th></tr></thead><tbody>{LINES.slice(0, lines).map((l) => <tr key={l.d} className="demo-pop border-b last:border-0"><td className="py-1">{l.d}</td><td>{l.q} {l.u}</td><td>{l.family}</td></tr>)}</tbody></table>}
            </>
          )}
        </div>
      </div>

      {phase === "done" && (
        <div role="status" className="demo-pop rounded-lg border border-primary/30 bg-primary/5 p-5">
          <p className="flex items-center gap-2 font-semibold text-primary"><Check className="h-5 w-5" />Facture lue : tout est rangé au bon endroit</p>
          <p className="mt-2 text-sm text-muted-foreground">Les {LINES.length} articles ont été classés par famille de produits dans <strong>Achats & Stocks</strong>, la dépense est enregistrée dans <strong>Dépenses</strong> avec son fournisseur, et la TVA déductible est prise en compte dans <strong>TVA</strong>. Vous pouvez vérifier chacun d'eux dans l'onglet correspondant.</p>
          <p className="mt-3 text-xs text-muted-foreground">Exemple fictif : dans votre espace, vous déposez votre vraie facture (PDF ou photo) et vous gardez la main pour corriger avant de valider.</p>
          <div className="mt-4 flex flex-wrap gap-2"><Button asChild><Link to="/tarifs">Débloquer toutes les fonctions</Link></Button></div>
        </div>
      )}
    </div>
  );
}
