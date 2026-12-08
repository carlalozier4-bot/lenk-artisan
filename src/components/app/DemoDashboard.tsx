import { Euro, HardHat, Lock, Sparkles, TrendingUp, Wallet } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { PageHeader, Kpi, KpiGrid, Panel, Status, Code } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { CHANTIERS, DEBOURSE_COMPOSANTES, type Chantier } from "@/data/mock";

const statutTone = { "En cours": "info", "Réception": "warning", "Démarrage": "brand", "Terminé": "success" } as const;
/** Montant volontairement flouté : la démonstration montre la forme du cockpit, pas les chiffres ni les règles de calcul. */
const Masked = ({ w = "w-16" }: { w?: string }) => <span aria-label="Disponible avec un compte" className={`inline-block h-3.5 ${w} select-none rounded bg-muted-foreground/25 align-middle blur-[3px]`} />;

/** Aperçu public : même cockpit que l'application, sans les montants détaillés ni les paramètres de calcul. */
export function DemoDashboard() {
  const total = DEBOURSE_COMPOSANTES.reduce((a, b) => a + b.montant, 0);
  return (
    <>
      <PageHeader pole="Pilotage" title="Tableau de bord" description="Vue consolidée de l'activité, de la rentabilité et du revenu réel du dirigeant." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
        <span className="flex items-center gap-2"><Lock className="h-4 w-4 text-primary" />Aperçu de l’interface : les chiffres détaillés et les calculs sont réservés aux comptes entreprise.</span>
        <Button asChild size="sm"><Link to="/auth">Créer mon compte</Link></Button>
      </div>
      <KpiGrid>
        <Kpi label="CA HT facturé" value="75 950 €" hint="3 chantiers actifs" icon={Euro} />
        <Kpi label="Déboursé sec total" value="•••• €" hint="Charges directes chantiers" icon={HardHat} />
        <Kpi label="Marge brute globale" value="•••• €" hint="Taux conforme à la cible" icon={TrendingUp} tone="success" />
        <Kpi label="Reste à vivre réel" value="•••• €" hint="Après réserves fiscales et matelas" icon={Wallet} tone="info" />
      </KpiGrid>
      <div className="mb-4"><Panel title="Pare-feu fiscal & sanctuarisation" subtitle="L’argent protégé n’est pas votre revenu disponible">
        <div className="space-y-3 p-4">
          <div className="flex h-9 overflow-hidden rounded-md text-[11px] font-semibold text-primary-foreground" aria-hidden="true">
            <div className="flex items-center justify-center bg-destructive/85" style={{ width: "34%" }}><Lock className="mr-1 h-3 w-3" />Protégé</div>
            <div className="flex flex-1 items-center justify-center bg-gradient-to-r from-success to-success/70">Reste à vivre</div>
          </div>
          <p className="text-xs text-muted-foreground">Les réserves (cotisations, impôts, TVA, matelas) sont calculées automatiquement d’après votre statut réel, dès la création de votre compte.</p>
        </div>
      </Panel></div>
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Panel title="Décomposition du déboursé sec" subtitle="Par composante">
          <div className="space-y-4 p-4">
            {DEBOURSE_COMPOSANTES.map((c, i) => (
              <div key={c.label}>
                <div className="mb-1.5 flex justify-between text-sm"><span>{c.label}</span><span className="tabular text-muted-foreground">{Math.round((c.montant / total) * 100)} %</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(c.montant / total) * 100}%`, background: `var(--chart-${i + 1})` }} /></div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Synthèse des chantiers" subtitle="Avancement et rentabilité des affaires">
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-medium">Code</th><th className="px-3 py-2 font-medium">Client</th><th className="px-3 py-2 font-medium">Avancement</th><th className="px-3 py-2 font-medium">Marge brute</th><th className="px-3 py-2 font-medium">Statut</th></tr></thead>
            <tbody>{CHANTIERS.map((r: Chantier) => (
              <tr key={r.code} className="border-b last:border-0"><td className="px-3 py-2"><Code>{r.code}</Code></td><td className="px-3 py-2 font-medium">{r.client}</td>
                <td className="px-3 py-2"><div className="h-2 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.round((r.facture / r.budget) * 100))}%` }} /></div></td>
                <td className="px-3 py-2"><Masked /></td><td className="px-3 py-2"><Status tone={statutTone[r.statut]}>{r.statut}</Status></td></tr>
            ))}</tbody></table></div>
        </Panel>
      </div>
      <div className="mt-4"><Panel title="Conseiller fiscal IA" subtitle="Analyse et optimisation à partir du profil réel de votre entreprise">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"><span className="flex items-center gap-2 text-muted-foreground"><Sparkles className="h-4 w-4 text-primary" />« Où en suis-je par rapport aux seuils de TVA et de micro-entreprise ? »</span><Button asChild size="sm" variant="outline"><Link to="/auth">Essayer avec mon profil</Link></Button></div>
      </Panel></div>
    </>
  );
}
