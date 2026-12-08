import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { assignPendingRental, listPendingRentals, removePendingRental, type PendingRental } from "@/lib/pending-rentals.functions";
import { supabase } from "@/integrations/supabase/client";
import { eur, fdate } from "@/lib/fmt";
import type { FleetItem } from "@/lib/fleet";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { DataTable, Panel } from "./ui";

/** Factures de location lues par l'IA : l'utilisateur choisit la bonne fiche (véhicule, engin ou matériel). */
export function PendingRentals({ company, items }: { company: Company; items: FleetItem[] }) {
  const list = useServerFn(listPendingRentals), assign = useServerFn(assignPendingRental), remove = useServerFn(removePendingRental), qc = useQueryClient();
  const q = useQuery({ queryKey: ["pending-rentals", company.id], queryFn: () => list({ data: { companyId: company.id } }) });
  const [pick, setPick] = useState<Record<string, string>>({}), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(""), [confirmId, setConfirmId] = useState("");
  const targets = [...items].sort((a, b) => Number(b.mode === "rented") - Number(a.mode === "rented") || a.row.name.localeCompare(b.row.name));
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ["pending-rentals", company.id] }); await Promise.all(["vehicles", "equipment"].map((t) => qc.invalidateQueries({ queryKey: ["business", company.id, t] }))); await qc.invalidateQueries({ queryKey: ["operating-invoices", company.id] }); };

  async function open(r: PendingRental) {
    if (!r.storage_path) return;
    const s = await supabase.storage.from("company-documents").createSignedUrl(r.storage_path, 300, { download: r.file_name || true });
    if (s.error || !s.data) { setError("Téléchargement impossible : " + (s.error?.message ?? "lien indisponible")); return; }
    window.open(s.data.signedUrl, "_blank", "noopener");
  }
  async function classify(r: PendingRental) {
    const v = pick[r.id] ?? "", [table, itemId] = v.split(":");
    if (!table || !itemId) { setError("Choisissez la fiche concernée."); return; }
    setBusy(r.id); setError(""); setNotice("");
    try { await assign({ data: { companyId: company.id, id: r.id, table: table as "vehicles" | "equipment", itemId } }); setNotice("Facture classée dans la fiche."); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Classement impossible"); }
    finally { setBusy(""); }
  }
  async function discard(r: PendingRental) {
    if (confirmId !== r.id) { setConfirmId(r.id); return; }
    setBusy(r.id);
    try { await remove({ data: { companyId: company.id, id: r.id } }); if (r.storage_path) await supabase.storage.from("company-documents").remove([r.storage_path]); setConfirmId(""); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
    finally { setBusy(""); }
  }

  return (
    <Panel title="Factures de location à classer" subtitle="Lues par l’IA : choisissez la fiche du véhicule, de l’engin ou du matériel concerné">
      {q.error ? <p role="alert" className="p-4">Factures à classer inaccessibles.</p> : (q.data ?? []).length === 0 ? <p className="p-4 text-sm text-muted-foreground">Rien à classer. Quand vous déposez une facture de location dans la lecture IA (Dépenses), elle arrive ici.</p> : (
        <DataTable rows={q.data ?? []} cols={[
          { key: "d", label: "Date", render: (r) => (r.invoice_date ? fdate(r.invoice_date) : "—") },
          { key: "s", label: "Fournisseur", render: (r) => r.supplier || "—" },
          { key: "n", label: "N°", render: (r) => r.number || "—" },
          { key: "h", label: "HT", align: "right", render: (r) => eur(r.amount_ht) },
          { key: "f", label: "Fiche concernée", render: (r) => <select aria-label={`Fiche pour la facture ${r.number || r.supplier}`} className="native-select" value={pick[r.id] ?? ""} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })}><option value="">Choisir…</option>{targets.map((i) => <option key={i.row.id} value={`${i.table}:${i.row.id}`}>{i.row.name}{i.mode === "rented" ? " (location)" : ""}</option>)}</select> },
          { key: "a", label: "", render: (r) => <span className="inline-flex gap-1">{r.storage_path && <Button size="sm" variant="outline" onClick={() => void open(r)}><Download />Voir</Button>}<Button size="sm" disabled={busy === r.id} onClick={() => void classify(r)}>Classer</Button><Button size="sm" variant={confirmId === r.id ? "destructive" : "outline"} disabled={busy === r.id} onClick={() => void discard(r)}>{confirmId === r.id ? "Confirmer" : "Supprimer"}</Button></span> },
        ]} />
      )}
      {notice && <p role="status" className="p-3 text-sm text-success">{notice}</p>}
      {error && <p role="alert" className="p-3 text-sm text-destructive">{error}</p>}
    </Panel>
  );
}
