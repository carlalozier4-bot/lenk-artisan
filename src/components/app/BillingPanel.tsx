import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { openBillingPortal, startCheckout } from "@/lib/billing.functions";
import { PLANS, INSTALLMENTS, canSplit, firstCharge, installmentAmount, startMonthly, accessState, type PayMode, type PlanKey } from "@/lib/billing";
import type { Company } from "@/types/btp";
import { Panel, Status } from "./ui";

const euros = (cents: number) => (cents / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fr = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });
const SHORT: Record<PlanKey, string> = { autonome: PLANS.autonome.short, visio: PLANS.visio.short, delegation: PLANS.delegation.short };

export function BillingPanel({ company }: { company: Company }) {
  const checkout = useServerFn(startCheckout), portal = useServerFn(openBillingPortal);
  const [busy, setBusy] = useState<string>(""), [error, setError] = useState("");
  const [pay, setPay] = useState<PayMode>("full"), [setup, setSetup] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const state = accessState(company, today);
  const returned = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("paiement") : null;

  async function go(key: string, action: () => Promise<{ url: string }>) {
    setBusy(key); setError("");
    try { window.location.href = (await action()).url; }
    catch (e) { setError(e instanceof Error ? e.message : "Paiement indisponible"); setBusy(""); }
  }

  const label = {
    active: <Status tone="success">Offre active</Status>,
    trial: <Status tone="warning">Aucune offre active</Status>,
    trial_expired: <Status tone="warning">Aucune offre active</Status>,
    past_due: <Status tone="warning">Paiement en échec</Status>,
    canceled: <Status tone="danger">Offre résiliée</Status>,
  }[state];

  return (
    <Panel title="Mon offre LENK OS" subtitle="Paiement sécurisé par Stripe" actions={label}>
      <div className="space-y-4 p-4">
        {returned === "ok" && state !== "active" && <p role="status" className="text-sm">Merci ! Votre paiement est en cours de confirmation, l’accès s’active en quelques secondes. Rechargez la page si besoin.</p>}
        {returned === "annule" && <p role="status" className="text-sm text-muted-foreground">Paiement annulé : rien n’a été débité.</p>}
        {state === "active" && company.plan && (
          <div className="text-sm">
            <p><strong>{SHORT[company.plan as PlanKey] ?? company.plan}</strong>{company.plan_since ? ` · depuis le ${fr(company.plan_since.slice(0, 10))}` : ""}</p>
            {company.commitment_ends_on && <p className="text-muted-foreground">Engagement jusqu’au {fr(company.commitment_ends_on)}.</p>}
            <p className="mt-1 text-muted-foreground">Un seul compte par entreprise, non transférable.</p>
          </div>
        )}
        {state !== "active" && (
          <>
            <div role="group" aria-label="Mode de règlement de la licence" className="inline-flex rounded-md border p-0.5 text-xs">
              {(["full", "x3"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={pay === m} onClick={() => setPay(m)} className={`rounded px-3 py-1.5 ${pay === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{m === "full" ? "Licence en 1 fois" : `Licence en ${INSTALLMENTS} fois sans frais`}</button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(Object.values(PLANS)).map((p) => (
                <div key={p.key} className="flex flex-col rounded-lg border p-4">
                  <h3 className="text-sm font-semibold">{SHORT[p.key]}</h3>
                  {p.upfront ? (
                    <>
                      <p className="mt-2 text-xl font-semibold tabular">{pay === "x3" && canSplit(p) ? `${INSTALLMENTS} × ${euros(installmentAmount(p))}` : euros(p.upfront)}<span className="ml-1 text-xs font-normal text-muted-foreground">licence</span></p>
                      <p className="text-xs text-muted-foreground">+ frais de fonctionnement dégressifs : {euros(startMonthly(p))}/mois puis jusqu’à {euros(p.monthly)}, engagement {p.commitmentMonths} mois</p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-xl font-semibold tabular">{euros(p.monthly)}<span className="ml-1 text-xs font-normal text-muted-foreground">par mois, sans engagement</span></p>
                      {p.setupAddon && <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" checked={setup} onChange={(e) => setSetup(e.target.checked)} />Aide au paramétrage en visio : {euros(p.setupAddon)}, une seule fois</label>}
                    </>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">Premier règlement : <strong className="tabular">{euros(firstCharge(p, pay, setup && !!p.setupAddon))}</strong></p>
                  <Button className="mt-4" variant={p.key === "visio" ? "default" : "outline"} disabled={busy !== ""} onClick={() => go(p.key, () => checkout({ data: { plan: p.key, pay, ...(setup && p.setupAddon ? { setup: true } : {}) } }))}>
                    {busy === p.key ? "Redirection…" : "Choisir"}
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}
        {company.stripe_customer_id && (
          <Button variant="outline" disabled={busy !== ""} onClick={() => go("portal", () => portal())}>
            {busy === "portal" ? "Redirection…" : "Gérer mon abonnement et mes factures"}
          </Button>
        )}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">Prix TTC. TVA non applicable, art. 293 B du CGI.</p>
      </div>
    </Panel>
  );
}
