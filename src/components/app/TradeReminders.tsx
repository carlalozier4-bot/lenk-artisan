import { ExternalLink } from "lucide-react";
import type { Company } from "@/types/btp";
import { rulesFor } from "@/lib/trade-rules";
import { showsAll, tradeLabel } from "@/lib/trades";
import { Panel } from "./ui";

/** Rappels réglementaires propres aux métiers de l'entreprise (Guide juridique). */
export function TradeReminders({ company }: { company: Company }) {
  const chosen = company.trade_keys ?? [], rules = rulesFor(chosen);
  return (
    <Panel title="Selon vos métiers" subtitle={showsAll(chosen) ? "Toutes activités : tous les rappels sont affichés" : chosen.map(tradeLabel).join(" · ")}>
      <p className="px-4 pt-3 text-xs text-muted-foreground">Rappels généraux, à vérifier selon votre situation. Ils ne remplacent pas un conseil juridique. Vos activités se modifient dans Paramètres.</p>
      <ul className="divide-y">
        {rules.map((r) => (
          <li key={r.id} className="space-y-1 p-4 text-sm">
            <p className="font-medium">{r.title}</p>
            <p className="leading-relaxed text-muted-foreground">{r.text}</p>
            <p className="text-xs text-muted-foreground">
              {r.verified ? "Vérifié sur" : "Source partielle :"}{" "}
              <a className="inline-flex items-center gap-1 text-primary underline" href={r.sourceUrl} target="_blank" rel="noreferrer noopener">{r.source}<ExternalLink className="h-3 w-3" /></a>
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
