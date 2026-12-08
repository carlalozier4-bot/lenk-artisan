import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { FileDown, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FIELDS, type ImmoTable, type Row } from "@/lib/immo";
import { saveImmo } from "@/lib/immo.functions";
import { csvTemplate, mapImport, parseCsv, type ImportLine } from "@/lib/immo-import";

/** Import d'un fichier CSV (export Excel) : biens ou baux, avec aperçu et erreurs ligne par ligne avant validation. */
export function ImmoImport({
  companyId,
  table,
  refs,
  label,
}: {
  companyId: string;
  table: ImmoTable;
  refs: Partial<Record<ImmoTable, Row[]>>;
  label: string;
}) {
  const save = useServerFn(saveImmo),
    qc = useQueryClient(),
    file = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false),
    [lines, setLines] = useState<ImportLine[]>([]),
    [unknown, setUnknown] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  const fields = FIELDS[table].filter((f) => f.kind !== "employee");
  const ok = lines.filter((l) => l.errors.length === 0);

  async function read(f: File) {
    setMsg("");
    const m = mapImport(parseCsv(await f.text()), fields, refs);
    setLines(m.lines);
    setUnknown(m.unknown);
    if (m.lines.length === 0) setMsg("Fichier vide ou colonnes non reconnues.");
  }
  async function go() {
    setBusy(true);
    let done = 0;
    const failed: string[] = [];
    for (const l of ok) {
      try {
        await save({ data: { table, companyId, values: l.values } });
        done++;
      } catch (e) {
        failed.push(`Ligne ${l.n} : ${e instanceof Error ? e.message : "échec"}`);
      }
    }
    await qc.invalidateQueries({ queryKey: ["immo", companyId] });
    setBusy(false);
    setLines([]);
    setMsg(
      `${done} ligne(s) importée(s).${failed.length ? ` Échecs : ${failed.join(" · ")}` : ""}`,
    );
  }
  function template() {
    const blob = new Blob([csvTemplate(fields)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `modele-import-${table}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Upload />
        Importer {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Importer {label}</DialogTitle>
            <DialogDescription>
              Dans Excel : « Enregistrer sous » → CSV. Les colonnes sont reconnues par leur titre ;
              téléchargez le modèle pour les avoir exactes. Dates au format JJ/MM/AAAA.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={template}>
              <FileDown />
              Télécharger le modèle
            </Button>
            <Button onClick={() => file.current?.click()} disabled={busy}>
              <Upload />
              Choisir mon fichier CSV
            </Button>
            <input
              ref={file}
              type="file"
              accept=".csv,text/csv,text/plain"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void read(f);
                e.target.value = "";
              }}
            />
          </div>
          {unknown.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Colonnes ignorées (non reconnues) : {unknown.join(", ")}
            </p>
          )}
          {lines.length > 0 && (
            <>
              <p className="text-sm">
                <strong>{ok.length}</strong> ligne(s) prête(s) ·{" "}
                <strong>{lines.length - ok.length}</strong> avec erreur (ignorées)
              </p>
              <ul className="max-h-60 space-y-1 overflow-y-auto text-xs">
                {lines.map((l) => (
                  <li key={l.n} className={l.errors.length ? "text-destructive" : ""}>
                    Ligne {l.n} :{" "}
                    {l.errors.length
                      ? l.errors.join(" ; ")
                      : String(l.values["address"] ?? l.values["tenant_name"] ?? "OK")}
                  </li>
                ))}
              </ul>
              <Button onClick={() => void go()} disabled={busy || ok.length === 0}>
                {busy ? "Import en cours…" : `Importer ${ok.length} ligne(s)`}
              </Button>
            </>
          )}
          {msg && (
            <p role="status" className="text-sm">
              {msg}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
