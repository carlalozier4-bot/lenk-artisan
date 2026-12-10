import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { analyzeArtExpense, saveArtExpenseWithStock } from "@/lib/artisan.functions";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, type ArtRow } from "@/lib/artisan";
import type { Company } from "@/types/btp";

type Line = {
  designation: string;
  total_ttc: number;
  material_id: string | null;
  material_quantity: number | null;
};
type Draft = {
  spent_on: string;
  supplier: string;
  category: string;
  description: string;
  amount_ttc: number;
  payment_method: string;
  supplier_invoice: string;
  lines: Line[];
};

/** Réduit une photo (max 1600 px, JPEG) pour l'envoyer vite ; un PDF part tel quel. */
async function toDataUrl(file: File): Promise<string> {
  const raw = await new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => ko(new Error("Fichier illisible"));
    r.readAsDataURL(file);
  });
  if (file.type === "application/pdf") return raw;
  const img = await new Promise<HTMLImageElement>((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error("Image illisible (essayez une photo JPEG)"));
    i.src = raw;
  });
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

/** Bouton « Lire un ticket » : photo → dépense pré-remplie → enregistrement + entrées de stock reliées. */
export function ArtExpenseScan({ company, materials }: { company: Company; materials: ArtRow[] }) {
  const analyze = useServerFn(analyzeArtExpense),
    save = useServerFn(saveArtExpenseWithStock);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [done, setDone] = useState("");
  const unit = (id: string | null) => String(materials.find((m) => m.id === id)?.unit ?? "");

  async function read(files: FileList | null) {
    if (!files?.length) return;
    setBusy("read");
    setError("");
    setDone("");
    try {
      const urls = await Promise.all(Array.from(files).slice(0, 6).map(toDataUrl));
      const r = await analyze({ data: { companyId: company.id, files: urls } });
      setDraft({
        spent_on: r.date ?? new Date().toISOString().slice(0, 10),
        supplier: r.supplier,
        category: r.category,
        description: r.description || (r.invoice_number ? `Facture ${r.invoice_number}` : ""),
        amount_ttc: r.amount_ttc,
        payment_method: PAYMENT_METHODS.includes(r.payment_method as never) ? r.payment_method : "",
        supplier_invoice: r.invoice_number,
        lines: r.lines,
      });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(
        /pas encore activé/i.test(m)
          ? "La lecture par IA n'est pas encore activée sur votre logiciel (clé à ajouter par l'administratrice)."
          : m || "Lecture impossible, réessayez avec une photo plus nette.",
      );
    } finally {
      setBusy("");
    }
  }

  async function submit() {
    if (!draft) return;
    setBusy("save");
    setError("");
    try {
      const lines = draft.lines
        .filter((l) => l.material_id && (l.material_quantity ?? 0) > 0)
        .map((l) => ({
          material_id: l.material_id as string,
          quantity: Number(l.material_quantity),
          paid: Number(l.total_ttc) || 0,
          label: l.designation,
        }));
      const r = await save({ data: { companyId: company.id, ...draft, lines } });
      await qc.invalidateQueries({ queryKey: ["art", company.id] });
      await qc.invalidateQueries({ queryKey: ["art-refs", company.id] });
      setDone(
        `Dépense enregistrée${r.moves ? ` et ${r.moves} entrée(s) de stock ajoutée(s) dans « Mouvements de stock »` : ""}.`,
      );
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setBusy("");
    }
  }
  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const setLine = (i: number, p: Partial<Line>) =>
    setDraft((d) =>
      d ? { ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) } : d,
    );

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setOpen(true);
          setDraft(null);
          setError("");
          setDone("");
        }}
      >
        <Camera /> Lire un ticket (IA)
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Lire un ticket ou une facture d'achat</DialogTitle>
            <DialogDescription>
              Prenez en photo le ticket (ou ajoutez le PDF). L'IA remplit la dépense et reconnaît
              vos matières : chaque matière reconnue entre dans le stock avec son prix. Vérifiez
              avant d'enregistrer.
            </DialogDescription>
          </DialogHeader>
          {!draft && (
            <div className="space-y-2">
              <Label htmlFor="scan-file">Photo(s) ou PDF</Label>
              <Input
                id="scan-file"
                type="file"
                accept="image/*,application/pdf"
                multiple
                capture="environment"
                disabled={busy !== ""}
                onChange={(e) => void read(e.target.files)}
              />
              {busy === "read" && (
                <p role="status" className="flex items-center gap-2 text-sm">
                  <Loader2 className="h-4 w-4 animate-spin" /> Lecture en cours…
                </p>
              )}
            </div>
          )}
          {done && (
            <p role="status" className="rounded-md bg-success-soft p-3 text-sm">
              {done}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {draft && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor="sc-date">Date</Label>
                  <Input
                    id="sc-date"
                    type="date"
                    value={draft.spent_on}
                    onChange={(e) => patch({ spent_on: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sc-sup">Fournisseur</Label>
                  <Input
                    id="sc-sup"
                    value={draft.supplier}
                    onChange={(e) => patch({ supplier: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="sc-amt">Montant TTC (€)</Label>
                  <Input
                    id="sc-amt"
                    type="number"
                    step="0.01"
                    min="0"
                    value={draft.amount_ttc}
                    onChange={(e) => patch({ amount_ttc: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label htmlFor="sc-cat">Catégorie</Label>
                  <select
                    id="sc-cat"
                    className="native-select w-full"
                    value={draft.category}
                    onChange={(e) => patch({ category: e.target.value })}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="sc-pm">Moyen de paiement</Label>
                  <select
                    id="sc-pm"
                    className="native-select w-full"
                    value={draft.payment_method}
                    onChange={(e) => patch({ payment_method: e.target.value })}
                  >
                    <option value="">—</option>
                    {PAYMENT_METHODS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="sc-inv">N° de facture</Label>
                  <Input
                    id="sc-inv"
                    value={draft.supplier_invoice}
                    onChange={(e) => patch({ supplier_invoice: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="sc-desc">Description</Label>
                <Input
                  id="sc-desc"
                  value={draft.description}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Articles du ticket</p>
                {draft.lines.length === 0 && (
                  <p className="text-sm text-muted-foreground">Aucun article détaillé lu.</p>
                )}
                {draft.lines.map((l, i) => (
                  <div
                    key={i}
                    className="grid grid-cols-1 gap-2 rounded-md border p-2 sm:grid-cols-[1fr_90px_1fr_110px]"
                  >
                    <span className="self-center text-sm">{l.designation}</span>
                    <Input
                      aria-label={`Montant ligne ${i + 1}`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={l.total_ttc}
                      onChange={(e) => setLine(i, { total_ttc: Number(e.target.value) })}
                    />
                    <select
                      aria-label={`Matière ligne ${i + 1}`}
                      className="native-select"
                      value={l.material_id ?? ""}
                      onChange={(e) => setLine(i, { material_id: e.target.value || null })}
                    >
                      <option value="">Pas une matière du stock</option>
                      {materials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {String(m.name)} ({String(m.unit)})
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <Input
                        aria-label={`Quantité ligne ${i + 1}`}
                        type="number"
                        step="0.01"
                        min="0"
                        disabled={!l.material_id}
                        value={l.material_quantity ?? ""}
                        onChange={(e) => setLine(i, { material_quantity: Number(e.target.value) })}
                      />
                      <span className="text-xs text-muted-foreground">{unit(l.material_id)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDraft(null)}>
                  Recommencer
                </Button>
                <Button disabled={busy !== ""} onClick={() => void submit()}>
                  {busy === "save" ? "Enregistrement…" : "Enregistrer la dépense"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
