import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { startFiscalCheckout } from "@/lib/fiscal-advisor.functions";
import { FISCAL_PACKS, FRANCHISE_MENTION } from "@/lib/billing";

const price = (c: number) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2 });

/** Achat de questions pour le conseiller fiscal IA (paiement unique Stripe, crédité par le webhook). Réservé au dirigeant : le serveur refuse les autres. */
export function BuyFiscalQuestions() {
  const buy = useServerFn(startFiscalCheckout);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  async function go(pack: keyof typeof FISCAL_PACKS) { setBusy(pack); setError(""); try { const r = await buy({ data: { pack } }); if (r.url) window.location.assign(r.url); } catch (e) { setError(e instanceof Error ? e.message : "Achat impossible"); setBusy(""); } }
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap gap-2">{Object.values(FISCAL_PACKS).map((p) => <Button key={p.key} type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void go(p.key)}>{busy === p.key ? "Redirection…" : `${p.credits} questions · ${price(p.amount)} €`}</Button>)}</div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <p className="text-[11px] text-muted-foreground">Paiement sécurisé par Stripe. Prix TTC. {FRANCHISE_MENTION}</p>
    </div>
  );
}
