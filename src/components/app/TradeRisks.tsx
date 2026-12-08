import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { saveBusiness } from "@/lib/btp.functions";
import { risksFor } from "@/lib/trade-rules";
import type { BusinessRow, Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Panel } from "./ui";

/** Risques types selon les métiers, à ajouter au DUERP en un clic. Rien n'est ajouté sans votre clic ; à évaluer par l'entreprise. */
export function TradeRisks({ company, existing }: { company: Company; existing: BusinessRow[] }) {
  const save = useServerFn(saveBusiness), qc = useQueryClient();
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const have = new Set(existing.map((r) => r.name.trim().toLowerCase()));
  const todo = risksFor(company.trade_keys).filter((r) => !have.has(r.name.toLowerCase()));
  async function add(list: typeof todo, key: string) {
    setBusy(key); setError("");
    try {
      for (const r of list) await save({ data: { companyId: company.id, table: "safety_duerp", name: r.name, category: "Risque DUERP", dueDate: null, notes: "Risque type proposé selon vos métiers : à évaluer (fréquence, gravité).", details: { employeeId: "", reference: "", action: r.action } } });
      await qc.invalidateQueries({ queryKey: ["business", company.id, "safety_duerp"] });
    } catch (err) { setError(err instanceof Error ? err.message : "Ajout impossible"); } finally { setBusy(""); }
  }
  if (!todo.length) return null;
  return (
    <Panel title="Risques types selon vos métiers" subtitle="Points de départ pour votre DUERP, à évaluer et compléter par vos soins">
      <ul className="divide-y">
        {todo.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-3 p-3 text-sm">
            <div><p className="font-medium">{r.name}</p><p className="text-xs text-muted-foreground">{r.action}</p></div>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => add([r], r.name)}>Ajouter</Button>
          </li>
        ))}
      </ul>
      <div className="p-3"><Button size="sm" disabled={!!busy} onClick={() => add(todo, "all")}>Tout ajouter ({todo.length})</Button>{error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}</div>
    </Panel>
  );
}
