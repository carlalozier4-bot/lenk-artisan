import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, FileSearch, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Panel, Status } from "./ui";
import { useAutoRefs } from "./AutoModule";
import {
  checkDocuments,
  decideDocCheck,
  listDocChecks,
  type DocCheckRow,
} from "@/lib/auto-docs.functions";
import { MAX_DOC_DATA_URL, MAX_DOC_FILES, OFFICIAL_CHECKS, type Finding } from "@/lib/auto-docs";
import { receiptImages } from "@/lib/upload-images";
import type { Company } from "@/types/btp";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Analyse impossible");
const riskTone = (r: string) => (r === "Élevé" ? "danger" : r === "Moyen" ? "warning" : "success");
const levelTone = (l: Finding["level"]) =>
  l === "danger" ? "danger" : l === "warning" ? "warning" : "info";

/** Réduit une image (data URL) en JPEG sous la limite d'envoi, en gardant la lisibilité du texte. */
async function shrink(dataUrl: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Image illisible"));
    i.src = dataUrl;
  });
  for (const [side, quality] of [
    [2200, 0.85],
    [1800, 0.8],
    [1500, 0.72],
    [1200, 0.65],
  ] as const) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    const ctx = c.getContext("2d");
    if (!ctx) break;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", quality);
    if (out.length <= MAX_DOC_DATA_URL) return out;
  }
  throw new Error("Photo trop lourde : recadrez le document.");
}

function Findings({ items }: { items: Finding[] }) {
  if (items.length === 0)
    return <p className="text-sm text-muted-foreground">Aucune anomalie détectée.</p>;
  return (
    <ul className="space-y-2">
      {items.map((f, i) => (
        <li key={i} className="flex gap-2 text-sm">
          <Status tone={levelTone(f.level)}>
            {f.level === "danger" ? "Alerte" : f.level === "warning" ? "À vérifier" : "Info"}
          </Status>
          <span>
            <strong>{f.label}</strong> — {f.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Contrôle & conformité : agent IA de vérification des papiers (signaux de fraude, jamais une certification). */
export function AutoDocCheck({ company }: { company: Company }) {
  const check = useServerFn(checkDocuments),
    list = useServerFn(listDocChecks),
    decide = useServerFn(decideDocCheck),
    qc = useQueryClient();
  const refs = useAutoRefs(company.id, ["auto_vehicles", "auto_parties"]);
  const history = useQuery({
    queryKey: ["auto-doc-checks", company.id],
    queryFn: () => list({ data: { companyId: company.id } }),
  });
  const [vehicleId, setVehicleId] = useState(""),
    [partyId, setPartyId] = useState(""),
    [files, setFiles] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState(""),
    [result, setResult] = useState<{ risk: string; score: number; findings: Finding[] } | null>(
      null,
    );

  async function run() {
    setBusy(true);
    setMsg("");
    setResult(null);
    try {
      const images: string[] = [];
      for (const f of files)
        for (const img of await receiptImages(f)) images.push(await shrink(img));
      if (images.length === 0) throw new Error("Ajoutez au moins une photo ou un PDF.");
      if (images.length > MAX_DOC_FILES)
        throw new Error(`${MAX_DOC_FILES} pages maximum par vérification.`);
      const r = await check({
        data: {
          companyId: company.id,
          vehicleId: vehicleId || null,
          partyId: partyId || null,
          label: "",
          files: images,
        },
      });
      setResult(r);
      setFiles([]);
      await qc.invalidateQueries({ queryKey: ["auto-doc-checks", company.id] });
    } catch (e) {
      setMsg(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  async function setDecision(r: DocCheckRow, decision: DocCheckRow["decision"]) {
    try {
      await decide({ data: { companyId: company.id, id: r.id, decision } });
      await qc.invalidateQueries({ queryKey: ["auto-doc-checks", company.id] });
    } catch (e) {
      window.alert(errMsg(e));
    }
  }

  const vehicles = refs.data?.auto_vehicles ?? [],
    parties = refs.data?.auto_parties ?? [];
  return (
    <div className="space-y-6">
      <Panel
        title="Vérification des papiers (agent IA)"
        subtitle="Carte grise, pièce d'identité, certificat de cession, non-gage, contrôle technique, facture… L'agent lit les documents, contrôle les codes (bande MRZ, VIN, plaque, dates) et compare les documents entre eux et avec votre fiche."
      >
        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <Label htmlFor="dc-veh">Véhicule (facultatif)</Label>
            <select
              id="dc-veh"
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              <option value="">—</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {[v.ref, v.make, v.model, v.plate].filter(Boolean).join(" · ")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="dc-party">Vendeur ou client (facultatif)</Label>
            <select
              id="dc-party"
              className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
            >
              <option value="">—</option>
              {parties.map((p) => (
                <option key={p.id} value={p.id}>
                  {String(p.name ?? "")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="dc-files">Photos ou PDF ({MAX_DOC_FILES} pages max)</Label>
            <Input
              id="dc-files"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              capture="environment"
              onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            />
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={busy || files.length === 0} onClick={() => void run()}>
            <FileSearch /> {busy ? "Analyse en cours…" : "Vérifier les papiers"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Les images sont analysées puis effacées : seul le résultat est conservé.
          </span>
        </div>
        {msg && (
          <p role="alert" className="mt-3 text-sm text-warning">
            {msg}
          </p>
        )}
        {result && (
          <div className="mt-4 space-y-3 rounded-lg border p-4">
            <p className="flex items-center gap-2 font-medium">
              <ShieldAlert className="h-4 w-4" />
              Risque <Status tone={riskTone(result.risk)}>{result.risk}</Status>
              <span className="text-sm text-muted-foreground">score {result.score}/100</span>
            </p>
            <Findings items={result.findings} />
          </div>
        )}
        <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
          <p>
            L'agent repère des signaux de fraude ; il ne certifie jamais qu'un document est
            authentique. La décision vous appartient. Complétez toujours par :
          </p>
          <ul className="mt-1 space-y-1">
            {OFFICIAL_CHECKS.map((c) => (
              <li key={c.url}>
                <a
                  className="inline-flex items-center gap-1 underline"
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {c.label} <ExternalLink className="h-3 w-3" />
                </a>
              </li>
            ))}
            <li>Comparer le VIN de la carte grise avec celui frappé sur le véhicule.</li>
          </ul>
        </div>
      </Panel>

      <Panel title="Historique des vérifications">
        {history.isPending ? (
          <p role="status">Chargement…</p>
        ) : (history.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune vérification pour l'instant.</p>
        ) : (
          <DataTable
            rows={history.data ?? []}
            cols={[
              {
                key: "date",
                label: "Date",
                render: (r) => new Date(r.created_at).toLocaleDateString("fr-FR"),
              },
              { key: "label", label: "Dossier", render: (r) => r.label || "—" },
              { key: "docs", label: "Documents", render: (r) => r.doc_kinds.join(", ") || "—" },
              {
                key: "risk",
                label: "Risque",
                render: (r) => <Status tone={riskTone(r.risk)}>{r.risk}</Status>,
              },
              {
                key: "find",
                label: "Anomalies",
                render: (r) =>
                  r.findings
                    .filter((f) => f.level !== "info")
                    .map((f) => f.label)
                    .join(" · ") || "—",
              },
              {
                key: "decision",
                label: "Décision",
                align: "right",
                render: (r) => (
                  <select
                    aria-label="Décision"
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                    value={r.decision}
                    onChange={(e) => void setDecision(r, e.target.value as DocCheckRow["decision"])}
                  >
                    <option>À décider</option>
                    <option>Vérifié</option>
                    <option>Refusé</option>
                  </select>
                ),
              },
            ]}
          />
        )}
      </Panel>
    </div>
  );
}
