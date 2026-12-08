import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download } from "lucide-react";
import { employeeDocumentUrl, listEmployeeDocuments, removeEmployeeDocument, uploadEmployeeDocument } from "@/lib/employee-documents.functions";
import { DOC_KINDS, checkState, docKindLabel } from "@/lib/employee-safety";
import { fdate } from "@/lib/fmt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Panel, Status } from "./ui";

const toDataUrl = (bytes: Uint8Array, mime: string) => {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
};
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });

/** Copies de diplômes, avis d'aptitude, habilitations : conservées dans un espace privé, téléchargeables par le dirigeant seul. */
export function EmployeeDocuments({ companyId, employeeId }: { companyId: string; employeeId: string }) {
  const list = useServerFn(listEmployeeDocuments), up = useServerFn(uploadEmployeeDocument), urlFn = useServerFn(employeeDocumentUrl), rm = useServerFn(removeEmployeeDocument), qc = useQueryClient();
  const q = useQuery({ queryKey: ["employee-docs", companyId, employeeId], queryFn: () => list({ data: { companyId, employeeId } }) });
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [confirmId, setConfirmId] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    const form = e.currentTarget, f = new FormData(form), file = f.get("file");
    try {
      if (!(file instanceof File) || !file.size) throw new Error("Choisissez un fichier.");
      if (file.size > 4_200_000) throw new Error("Fichier trop lourd : 4 Mo maximum.");
      const mime = file.type || (/\.pdf$/i.test(file.name) ? "application/pdf" : "");
      await up({ data: { companyId, employeeId, kind: String(f.get("kind")) as never, title: String(f.get("title") ?? ""), validUntil: String(f.get("validUntil") ?? "") || null, fileName: file.name, dataUrl: toDataUrl(new Uint8Array(await file.arrayBuffer()), mime) } });
      form.reset(); setNotice("Document ajouté."); await qc.invalidateQueries({ queryKey: ["employee-docs", companyId, employeeId] });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ajout impossible";
      try { const p = JSON.parse(msg) as Array<{ message?: string }>; setError(p.map((x) => x.message).filter(Boolean).join(" · ") || msg); } catch { setError(msg); }
    } finally { setBusy(false); }
  }
  async function open(id: string) { setError(""); try { const r = await urlFn({ data: { companyId, id } }); window.open(r.url, "_blank", "noopener"); } catch (err) { setError(err instanceof Error ? err.message : "Téléchargement impossible"); } }
  async function remove(id: string) {
    if (confirmId !== id) { setConfirmId(id); return; }
    try { await rm({ data: { companyId, id } }); setConfirmId(""); await qc.invalidateQueries({ queryKey: ["employee-docs", companyId, employeeId] }); } catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
  }
  return (
    <div className="space-y-4">
      <Panel title="Documents du salarié">
        {q.error ? <p role="alert" className="p-4">Documents inaccessibles.</p> : (q.data ?? []).length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun document pour l’instant.</p> : (
          <DataTable rows={q.data ?? []} cols={[
            { key: "k", label: "Type", render: (d) => docKindLabel(d.kind) },
            { key: "t", label: "Titre", render: (d) => <span className="font-medium">{d.title}</span> },
            { key: "f", label: "Fichier", render: (d) => d.file_name || "—" },
            { key: "v", label: "Valable jusqu’au", render: (d) => { if (!d.valid_until) return "—"; const s = checkState(d.valid_until, today()); return <span className="inline-flex items-center gap-2">{fdate(d.valid_until)}<Status tone={s.state === "depasse" ? "danger" : s.state === "bientot" ? "warning" : "success"}>{s.label}</Status></span>; } },
            { key: "a", label: "", render: (d) => <span className="inline-flex gap-1"><Button size="sm" variant="outline" onClick={() => void open(d.id)}><Download />Télécharger</Button><Button size="sm" variant={confirmId === d.id ? "destructive" : "outline"} onClick={() => void remove(d.id)}>{confirmId === d.id ? "Confirmer la suppression" : "Supprimer"}</Button></span> },
          ]} />
        )}
      </Panel>
      <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={submit}>
        <h3 className="font-semibold sm:col-span-2">Ajouter un document</h3>
        <div><Label htmlFor="doc-kind">Type</Label><select id="doc-kind" name="kind" className="native-select w-full" defaultValue="diplome">{DOC_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></div>
        <div><Label htmlFor="doc-title">Titre *</Label><Input id="doc-title" name="title" required maxLength={200} placeholder="CAP maçon, avis d’aptitude 2026…" /></div>
        <div><Label htmlFor="doc-valid">Valable jusqu’au (si le document expire)</Label><Input id="doc-valid" name="validUntil" type="date" /></div>
        <div><Label htmlFor="doc-file">Fichier (PDF, PNG, JPEG, 4 Mo max) *</Label><Input id="doc-file" name="file" type="file" required accept="application/pdf,image/png,image/jpeg,image/webp" /></div>
        <div className="sm:col-span-2"><Button disabled={busy}>Ajouter le document</Button></div>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-success">{notice}</p>}
      <p className="text-xs text-muted-foreground">Conservés dans un espace privé, visibles par vous seul. Pour l’avis d’aptitude médicale, ne joignez que la fiche ou l’avis d’aptitude remis par la médecine du travail, jamais de pièces médicales détaillées. Une date de validité déclenche une alerte avant l’échéance.</p>
    </div>
  );
}
