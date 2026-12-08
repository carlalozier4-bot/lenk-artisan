import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Plus } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import { addManualEntry } from "@/lib/ledger.functions";
import { PAYMENT_MODES, MODE_LABEL } from "@/lib/ledger";
import { OPERATING_CATEGORIES } from "@/lib/operating-invoices";
import { listOperatingInvoices, removeOperatingInvoice, saveOperatingInvoice } from "@/lib/operating-invoices.functions";
import { supabase } from "@/integrations/supabase/client";
import { invoicesOf, text, toItem } from "@/lib/fleet";
import { eur, fdate } from "@/lib/fmt";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, Panel } from "./ui";

const BUCKET = "company-documents";
const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
function F({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) { return <div className={wide ? "sm:col-span-2" : ""}><Label>{label}</Label>{children}</div>; }
type Line = { key: string; id: string | null; date: string; number: string; supplier: string; category: string; label: string; ht: number; ttc: number | null; path: string | null; fileName: string };

/** Encadré de bas de page « Factures & retenues » : toutes les factures que l'entreprise reçoit pour son fonctionnement (locations ajoutées depuis Parc & Locations + factures saisies ici). */
export function OperatingInvoices({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), listOp = useServerFn(listOperatingInvoices), saveOp = useServerFn(saveOperatingInvoice), removeOp = useServerFn(removeOperatingInvoice), addLedger = useServerFn(addManualEntry), qc = useQueryClient();
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [confirmId, setConfirmId] = useState(""), [year, setYear] = useState(""), [cat, setCat] = useState("");
  const veh = useQuery({ queryKey: ["business", company.id, "vehicles"], queryFn: () => list({ data: { companyId: company.id, table: "vehicles" } }) });
  const eq = useQuery({ queryKey: ["business", company.id, "equipment"], queryFn: () => list({ data: { companyId: company.id, table: "equipment" } }) });
  const ops = useQuery({ queryKey: ["operating-invoices", company.id], queryFn: () => listOp({ data: { companyId: company.id } }) });

  const rentals: Line[] = [...(veh.data ?? []).map((r) => toItem("vehicles", r)), ...(eq.data ?? []).map((r) => toItem("equipment", r))]
    .flatMap((it) => invoicesOf(it.d).map((i, k) => ({ key: `r-${it.row.id}-${k}`, id: null, date: i.date || "", number: i.number, supplier: text(it.d["supplier"]), category: "Location", label: it.row.name, ht: i.amountHt || 0, ttc: null, path: i.path, fileName: i.name })));
  const general: Line[] = (ops.data ?? []).map((o) => ({ key: o.id, id: o.id, date: o.invoice_date, number: o.number, supplier: o.supplier, category: o.category, label: o.notes, ht: o.amount_ht, ttc: o.amount_ttc, path: o.storage_path, fileName: o.file_name }));
  const all = [...rentals, ...general].sort((a, b) => b.date.localeCompare(a.date));
  const years = Array.from(new Set(all.map((l) => l.date.slice(0, 4)).filter(Boolean))).sort().reverse();
  const cats = Array.from(new Set(all.map((l) => l.category))).sort();
  const lines = all.filter((l) => (!year || l.date.startsWith(year)) && (!cat || l.category === cat));
  const totalHt = lines.reduce((s, l) => s + l.ht, 0);

  async function download(l: Line) {
    setError("");
    if (!l.path) return;
    const r = await supabase.storage.from(BUCKET).createSignedUrl(l.path, 300, { download: l.fileName || true });
    if (r.error || !r.data) { setError("Téléchargement impossible : " + (r.error?.message ?? "lien indisponible")); return; }
    window.open(r.data.signedUrl, "_blank", "noopener");
  }
  async function remove(l: Line) {
    if (!l.id) return;
    if (confirmId !== l.id) { setConfirmId(l.id); return; }
    setError("");
    try { await removeOp({ data: { companyId: company.id, id: l.id } }); if (l.path) await supabase.storage.from(BUCKET).remove([l.path]); setConfirmId(""); await qc.invalidateQueries({ queryKey: ["operating-invoices", company.id] }); }
    catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = e.currentTarget, f = new FormData(form), file = f.get("file");
    let path: string | null = null;
    try {
      let fileName = "";
      if (file instanceof File && file.size) {
        if (file.size > 4_200_000) throw new Error("Fichier trop lourd : 4 Mo maximum.");
        if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Format non pris en charge : PDF, PNG, JPEG ou WebP.");
        const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80);
        path = `${company.id}/fonctionnement/${crypto.randomUUID()}-${safe}`; fileName = file.name;
        const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type });
        if (up.error) { path = null; throw new Error("Fichier non envoyé : " + up.error.message); }
      }
      const ht = n(f.get("amountHt")), ttcRaw = String(f.get("amountTtc") ?? ""), ttc = ttcRaw === "" ? Math.round(ht * 1.2 * 100) / 100 : n(ttcRaw);
      const date = String(f.get("date") ?? "");
      try {
        await saveOp({ data: { companyId: company.id, category: String(f.get("category")) as never, supplier: String(f.get("supplier") ?? ""), number: String(f.get("number") ?? ""), invoiceDate: date, amountHt: ht, amountTtc: ttc, storagePath: path, fileName, notes: String(f.get("notes") ?? "") } });
      } catch (err) { if (path) await supabase.storage.from(BUCKET).remove([path]); throw err; }
      let ledgerMsg = "";
      if (f.get("ledger") === "on") {
        try {
          await addLedger({ data: { companyId: company.id, kind: "achat", bookedOn: date > todayParis() ? todayParis() : date, label: `${String(f.get("category"))} · ${String(f.get("supplier"))}${f.get("number") ? ` · facture ${String(f.get("number"))}` : ""}`.slice(0, 300), counterparty: String(f.get("supplier") ?? ""), amountTtc: ttc, paymentMode: String(f.get("mode") || "virement") as never, reference: String(f.get("number") ?? "") } });
          await qc.invalidateQueries({ queryKey: ["ledger", company.id] }); ledgerMsg = " Inscrite au registre des achats.";
        } catch (err) { ledgerMsg = ` Non inscrite au registre : ${err instanceof Error ? err.message : "erreur"}`; }
      }
      form.reset(); setOpen(false); setNotice(`Facture ajoutée.${ledgerMsg}`);
      await qc.invalidateQueries({ queryKey: ["operating-invoices", company.id] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ajout impossible";
      try { const p = JSON.parse(msg) as Array<{ message?: string }>; setError(p.map((x) => x.message).filter(Boolean).join(" · ") || msg); } catch { setError(msg); }
    } finally { setBusy(false); }
  }

  return (
    <div className="mt-8">
      <Panel title="Factures de fonctionnement de l’entreprise" subtitle="Téléphone, assurance, carburant, loyer, abonnements, entretien… et locations ajoutées depuis Parc & Locations"
        actions={<Button size="sm" onClick={() => { setOpen(true); setError(""); }}><Plus />Ajouter une facture</Button>}>
        <div className="flex flex-wrap gap-3 border-b p-3">
          <div><Label htmlFor="op-year">Année</Label><select id="op-year" className="native-select" value={year} onChange={(e) => setYear(e.target.value)}><option value="">Toutes</option>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
          <div><Label htmlFor="op-cat">Catégorie</Label><select id="op-cat" className="native-select" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Toutes</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></div>
        </div>
        {veh.error || eq.error || ops.error ? <p role="alert" className="p-4">Factures inaccessibles.</p> : lines.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucune facture de fonctionnement pour cette sélection.</p> : (
          <DataTable rows={lines} cols={[
            { key: "d", label: "Date", render: (l) => (l.date ? fdate(l.date) : "—") },
            { key: "c", label: "Catégorie", render: (l) => l.category },
            { key: "s", label: "Fournisseur", render: (l) => l.supplier || "—" },
            { key: "n", label: "N°", render: (l) => l.number || "—" },
            { key: "o", label: "Objet", render: (l) => l.label || "—" },
            { key: "h", label: "HT", align: "right", render: (l) => (l.ht ? eur(l.ht) : "—") },
            { key: "t", label: "TTC", align: "right", render: (l) => (l.ttc !== null ? eur(l.ttc) : "—") },
            { key: "a", label: "", render: (l) => <span className="inline-flex gap-1">{l.path && <Button size="sm" variant="outline" onClick={() => void download(l)}><Download />Télécharger</Button>}{l.id && <Button size="sm" variant={confirmId === l.id ? "destructive" : "outline"} onClick={() => void remove(l)}>{confirmId === l.id ? "Confirmer" : "Supprimer"}</Button>}</span> },
          ]} foot={<tr><td className="px-3 py-2" colSpan={5}>Total ({lines.length} facture{lines.length > 1 ? "s" : ""})</td><td className="px-3 py-2 text-right">{eur(totalHt)}</td><td colSpan={2} /></tr>} />
        )}
      </Panel>
      {notice && <p role="status" className="mt-2 text-sm text-success">{notice}</p>}
      {error && !open && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <p className="mt-2 text-xs text-muted-foreground">Les locations se modifient depuis leur fiche dans Parc & Locations. Les factures saisies ici peuvent être supprimées avec confirmation.</p>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[94dvh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>Ajouter une facture de fonctionnement</DialogTitle><DialogDescription>Facture reçue pour le fonctionnement de l’entreprise (hors facture client).</DialogDescription></DialogHeader>
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
            <F label="Catégorie *"><select name="category" className="native-select w-full" defaultValue="Autre">{OPERATING_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></F>
            <F label="Fournisseur *"><Input name="supplier" required maxLength={160} /></F>
            <F label="N° de facture"><Input name="number" maxLength={60} /></F>
            <F label="Date de la facture *"><Input name="date" type="date" required max={todayParis()} /></F>
            <F label="Montant HT (€) *"><Input name="amountHt" type="number" min="0" step="0.01" required /></F>
            <F label="Montant TTC (€) (vide : HT + 20 %)"><Input name="amountTtc" type="number" min="0" step="0.01" /></F>
            <F label="Note (objet, période…)" wide><Input name="notes" maxLength={500} /></F>
            <F label="Fichier (PDF, PNG, JPEG, 4 Mo max)" wide><Input name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" /></F>
            <div className="space-y-2 rounded-md bg-muted/40 p-3 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="ledger" /> Facture déjà payée : l’inscrire aussi au registre des achats</label>
              <F label="Mode de paiement"><select name="mode" className="native-select w-full" defaultValue="virement">{PAYMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></F>
              <p className="text-xs text-muted-foreground">Le registre est en écriture seule (annulation motivée uniquement). Ne cochez pas si le paiement figure sur un relevé bancaire que vous importez : il serait compté deux fois.</p>
            </div>
            {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
            <div className="sm:col-span-2"><Button disabled={busy}>Enregistrer la facture</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
