import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { declareWaste } from "@/lib/waste-declare.functions";
import { WASTE_FLUXES } from "@/lib/waste";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const sel = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

/** Espace salarié / sous-traitant : déclarer une évacuation de déchets sur un de ses chantiers. */
export function DeclareWaste({ projects }: { projects: Array<{ id: string; name: string }> }) {
  const send = useServerFn(declareWaste);
  const [kind, setKind] = useState<"flux" | "dangereux">("flux"), [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget, f = new FormData(form), text = (k: string) => String(f.get(k) ?? "").trim();
    setBusy(true); setError(""); setMessage("");
    try {
      await send({ data: { projectId: text("project"), kind, nature: text("nature"), ced: text("ced"), quantity: Number(f.get("quantity")), unit: text("unit") === "tonne" ? "tonne" : "kg", center: text("center"), bordereau: text("bordereau") } });
      setMessage("Évacuation déclarée : votre responsable la voit dans le registre."); form.reset();
    } catch (err) { setError(err instanceof Error ? err.message : "Déclaration impossible"); } finally { setBusy(false); }
  }
  if (projects.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="font-semibold">Déclarer une évacuation de déchets</h2>
      <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="d-project">Chantier</Label><select id="d-project" name="project" className={sel} required>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="d-kind">Type</Label><select id="d-kind" className={sel} value={kind} onChange={(e) => setKind(e.target.value as "flux" | "dangereux")}><option value="flux">Tri 7 flux</option><option value="dangereux">Dangereux (amiante, plomb, solvants)</option></select></div>
        {kind === "flux" ? <div className="space-y-1"><Label htmlFor="d-nature">Flux</Label><select id="d-nature" name="nature" className={sel}>{WASTE_FLUXES.map((x) => <option key={x}>{x}</option>)}</select></div>
          : <><div className="space-y-1"><Label htmlFor="d-nature">Nature du déchet</Label><Input id="d-nature" name="nature" required /></div><div className="space-y-1"><Label htmlFor="d-ced">Code CED</Label><Input id="d-ced" name="ced" placeholder="17 06 05*" /></div></>}
        <div className="space-y-1"><Label htmlFor="d-q">Quantité</Label><Input id="d-q" name="quantity" type="number" step="0.01" min="0.01" required /></div>
        <div className="space-y-1"><Label htmlFor="d-u">Unité</Label><select id="d-u" name="unit" className={sel} defaultValue="kg"><option value="kg">kg</option><option value="tonne">tonne</option></select></div>
        <div className="space-y-1"><Label htmlFor="d-c">Centre de traitement</Label><Input id="d-c" name="center" /></div>
        <div className="space-y-1"><Label htmlFor="d-b">N° bon de pesée / bordereau</Label><Input id="d-b" name="bordereau" /></div>
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
        {message && <p role="status" className="text-sm text-success sm:col-span-2">{message}</p>}
        <div className="sm:col-span-2"><Button disabled={busy} className="w-full sm:w-auto">{busy ? "Envoi…" : "Déclarer"}</Button></div>
      </form>
    </section>
  );
}
