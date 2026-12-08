import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileDown, ScanText } from "lucide-react";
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
import { DPE_CLASSES, type Row } from "@/lib/immo";
import { IMMO_TOOL_KEYS, IMMO_TOOLS } from "@/lib/ai-tool-packs";
import {
  createPoolCode,
  getCreditPool,
  getImmoToolStatus,
  joinCreditPool,
  leaveCreditPool,
  listCatalogLimits,
  setCatalogLimit,
  startImmoToolCheckout,
} from "@/lib/immo-ai-tools.functions";
import {
  getDiagnosticUrl,
  importDiagnostic,
  readDiagnostic,
} from "@/lib/immo-diagnostics.functions";
import { Panel } from "./ui";

const eur = (c: number) => `${(c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0 })} €`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

/** Paramètres → Forfaits IA : solde et achat de packs pour la lecture des diagnostics et les dictées. */
export function ImmoToolPacks({ companyId }: { companyId: string }) {
  const status = useServerFn(getImmoToolStatus),
    checkout = useServerFn(startImmoToolCheckout);
  const q = useQuery({
    queryKey: ["immo-tool-status", companyId],
    queryFn: () => status({ data: { companyId } }),
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState("");
  async function buy(tool: (typeof IMMO_TOOL_KEYS)[number], pack: string) {
    setBusy(pack);
    setError("");
    try {
      const r = await checkout({ data: { tool, pack } });
      window.location.href = r.url;
    } catch (e) {
      setError(errMsg(e));
      setBusy("");
    }
  }
  return (
    <Panel
      title="Forfaits IA de l'agence"
      subtitle="Chaque outil a son propre quota offert chaque mois, puis des packs sans expiration. Un outil n'utilise jamais le quota d'un autre."
    >
      <div className="grid gap-4 p-4 md:grid-cols-2">
        {IMMO_TOOL_KEYS.map((t) => {
          const def = IMMO_TOOLS[t],
            s = q.data?.[t];
          return (
            <div key={t} className="space-y-3 rounded-lg border p-3">
              <div>
                <p className="font-medium">{def.label}</p>
                <p className="text-xs text-muted-foreground">Utilisé dans « {def.where} ».</p>
              </div>
              <p className="text-sm" role="status">
                {s
                  ? `Offerts ce mois-ci : ${Math.min(s.used, s.free)} / ${s.free} · Crédits achetés : ${s.credits}`
                  : q.isPending
                    ? "Chargement…"
                    : "Solde indisponible"}
              </p>
              {def.packs.some((p) => p.pitch) && (
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {def.packs.map((p) => (
                    <li key={p.key}>
                      <strong>{p.title}</strong> : {p.pitch}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                {def.packs.map((p) => (
                  <Button
                    key={p.key}
                    size="sm"
                    variant="outline"
                    disabled={busy !== ""}
                    onClick={() => void buy(t, p.key)}
                  >
                    {p.title ? (
                      <span className="flex flex-col items-start text-left">
                        <span>
                          <strong>{p.title}</strong> · {eur(p.amount)}
                        </span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {p.credits} {def.unit}s suivies
                        </span>
                      </span>
                    ) : (
                      `${p.credits} ${def.unit}s · ${eur(p.amount)}`
                    )}
                  </Button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="px-4 pb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="px-4 pb-4">
        <CreditPoolBlock companyId={companyId} />
        <NegotiatorLimits companyId={companyId} />
      </div>
    </Panel>
  );
}

/** Solde de groupe : l'agence centrale achète, les agences rattachées consomment le même solde du catalogue. */
function CreditPoolBlock({ companyId }: { companyId: string }) {
  const info = useServerFn(getCreditPool),
    mk = useServerFn(createPoolCode),
    join = useServerFn(joinCreditPool),
    leave = useServerFn(leaveCreditPool),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["credit-pool", companyId],
    queryFn: () => info({ data: { companyId } }),
  });
  const [code, setCode] = useState(""),
    [typed, setTyped] = useState(""),
    [msg, setMsg] = useState("");
  async function act(fn: () => Promise<void>) {
    setMsg("");
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: ["credit-pool", companyId] });
      await qc.invalidateQueries({ queryKey: ["immo-tool-status"] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  const d = q.data;
  if (!d) return null;
  return (
    <div className="space-y-3 rounded-lg border p-3 text-sm">
      <div>
        <p className="font-medium">Solde de groupe (forfait Groupe)</p>
        <p className="text-xs text-muted-foreground">
          Plusieurs agences, un seul solde d'annonces : l'agence centrale achète le pack, les autres
          agences s'y rattachent avec un code et consomment le même solde. Leurs annonces offertes
          du mois restent individuelles.
        </p>
      </div>
      {d.pooledTo ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Rattachée au solde de <strong>{d.pooledTo.name}</strong> : ses crédits s'ajoutent aux
            vôtres.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void act(async () => void (await leave({ data: { companyId } })))}
          >
            Me détacher
          </Button>
        </div>
      ) : (
        <>
          {d.members.length > 0 && (
            <ul className="space-y-1">
              {d.members.map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <span>{m.name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void act(
                        async () => void (await leave({ data: { companyId, memberId: m.id } })),
                      )
                    }
                  >
                    Retirer
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void act(async () => setCode((await mk({ data: { companyId } })).code))
              }
            >
              {d.hasCode ? "Générer un nouveau code" : "Inviter mes agences"}
            </Button>
            {code && (
              <span role="status">
                Code à transmettre : <strong className="select-all font-mono">{code}</strong>{" "}
                (affiché une seule fois ; un nouveau code remplace l'ancien).
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor="pool-code" className="text-xs">
                J'ai un code d'agence centrale
              </Label>
              <Input
                id="pool-code"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="GRP-XXXX-XXXX-XXXX"
                className="w-56"
              />
            </div>
            <Button
              size="sm"
              disabled={typed.trim().length < 8}
              onClick={() =>
                void act(async () => {
                  await join({ data: { companyId, code: typed } });
                  setTyped("");
                })
              }
            >
              Me rattacher
            </Button>
          </div>
        </>
      )}
      {msg && (
        <p role="alert" className="text-destructive">
          {msg}
        </p>
      )}
    </div>
  );
}

type Read = Awaited<ReturnType<typeof readDiagnostic>>;

/** Import d'un diagnostic en PDF : lecture par l'IA, relecture par l'agence, puis enregistrement dans le dossier DDT du mandat. */
export function DiagnosticImport({ companyId, mandates }: { companyId: string; mandates: Row[] }) {
  const read = useServerFn(readDiagnostic),
    save = useServerFn(importDiagnostic),
    qc = useQueryClient(),
    input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState(""),
    [data, setData] = useState<Read | null>(null),
    [mandateId, setMandateId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  async function pick(f: File) {
    setBusy(true);
    setError("");
    setDone("");
    try {
      if (f.size > 8 * 1024 * 1024) throw new Error("Fichier trop lourd (8 Mo maximum).");
      const url = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("Lecture du fichier impossible."));
        r.readAsDataURL(f);
      });
      setFile(url);
      setData(await read({ data: { companyId, file: url } }));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  async function confirm() {
    if (!data || !mandateId) return setError("Choisissez le mandat concerné.");
    setBusy(true);
    setError("");
    try {
      await save({
        data: {
          companyId,
          mandateId,
          file,
          kind: data.kind,
          diagnostician: data.diagnostician,
          doneOn: data.doneOn,
          dpeClass: data.dpeClass,
          consumption: data.consumption,
          carrez: data.carrez,
          summary: data.summary,
        },
      });
      await qc.invalidateQueries({ queryKey: ["immo", companyId] });
      setData(null);
      setDone("Diagnostic importé dans le dossier DDT.");
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }
  const set = (patch: Partial<Read>) => data && setData({ ...data, ...patch });
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Button onClick={() => input.current?.click()} disabled={busy}>
        <ScanText />
        {busy && !data ? "Lecture en cours…" : "Importer un diagnostic (PDF)"}
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && void pick(e.target.files[0])}
      />
      <span className="text-xs text-muted-foreground">
        Lu par l'IA, vous relisez avant enregistrement. Forfait « lecture des diagnostics » : voir
        Paramètres.
      </span>
      {done && (
        <span role="status" className="text-sm">
          {done}
        </span>
      )}
      {error && !data && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
      <Dialog open={Boolean(data)} onOpenChange={(o) => !o && setData(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Relire le diagnostic lu</DialogTitle>
            <DialogDescription>
              Corrigez si besoin : l'IA peut se tromper. Rien n'est enregistré avant votre
              validation.
            </DialogDescription>
          </DialogHeader>
          {data && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="dg-m">Mandat concerné *</Label>
                <select
                  id="dg-m"
                  className="native-select w-full"
                  value={mandateId}
                  onChange={(e) => setMandateId(e.target.value)}
                >
                  <option value="">Choisir…</option>
                  {mandates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {[m.ref, m.address, m.city].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="dg-k">Type de diagnostic</Label>
                <Input
                  id="dg-k"
                  value={data.kind}
                  onChange={(e) => set({ kind: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="dg-d">Diagnostiqueur</Label>
                <Input
                  id="dg-d"
                  value={data.diagnostician}
                  onChange={(e) => set({ diagnostician: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="dg-o">Date</Label>
                  <Input
                    id="dg-o"
                    type="date"
                    value={data.doneOn}
                    onChange={(e) => set({ doneOn: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="dg-c">Classe DPE</Label>
                  <select
                    id="dg-c"
                    className="native-select w-full"
                    value={data.dpeClass}
                    onChange={(e) => set({ dpeClass: e.target.value })}
                  >
                    {DPE_CLASSES.map((c) => (
                      <option key={c} value={c}>
                        {c || "—"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <Label htmlFor="dg-s">Résultat lu</Label>
                <Input
                  id="dg-s"
                  value={data.summary}
                  onChange={(e) => set({ summary: e.target.value })}
                />
              </div>
              {data.validUntil && (
                <p className="text-xs text-muted-foreground">
                  Validité lue dans le document : jusqu'au{" "}
                  {data.validUntil.split("-").reverse().join("/")}.
                </p>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button onClick={() => void confirm()} disabled={busy}>
                {busy ? "Enregistrement…" : "Valider et enregistrer"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Ouvre le PDF du diagnostic archivé. */
export function DiagnosticPdfButton({ companyId, row }: { companyId: string; row: Row }) {
  const link = useServerFn(getDiagnosticUrl);
  if (!(row as Record<string, unknown>)["source_path"]) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        try {
          window.open((await link({ data: { companyId, id: row.id } })).url, "_blank", "noopener");
        } catch {
          /* lien indisponible : réessayer */
        }
      }}
    >
      <FileDown />
      PDF
    </Button>
  );
}

/** Solde visible d'un forfait IA (offerts du mois et crédits achetés), avec accès à l'achat. */
export function ToolStatusBadge({
  companyId,
  tool,
}: {
  companyId: string;
  tool: (typeof IMMO_TOOL_KEYS)[number];
}) {
  const status = useServerFn(getImmoToolStatus);
  const q = useQuery({
    queryKey: ["immo-tool-status", companyId],
    queryFn: () => status({ data: { companyId } }),
  });
  const s = q.data?.[tool];
  if (!s) return null;
  const left = Math.max(0, s.free - s.used);
  return (
    <p className="mb-4 rounded-lg border bg-muted/40 px-3 py-2 text-sm" role="status">
      <strong>{IMMO_TOOLS[tool].label}</strong> : {left} offert{left > 1 ? "s" : ""} restant
      {left > 1 ? "s" : ""} ce mois-ci sur {s.free} · {s.credits} crédit{s.credits > 1 ? "s" : ""}{" "}
      acheté{s.credits > 1 ? "s" : ""}.{" "}
      <a href="/parametres" className="underline">
        Acheter un pack
      </a>
    </p>
  );
}

/** Plafond mensuel d'annonces par négociateur : évite qu'une personne vide le solde de toute l'agence. */
function NegotiatorLimits({ companyId }: { companyId: string }) {
  const list = useServerFn(listCatalogLimits),
    save = useServerFn(setCatalogLimit),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["catalog-limits", companyId],
    queryFn: () => list({ data: { companyId } }),
    retry: false,
  });
  const [draft, setDraft] = useState<Record<string, string>>({}),
    [msg, setMsg] = useState("");
  if (!q.data || q.data.people.length === 0) return null;
  async function apply(userId: string, raw: string) {
    setMsg("");
    const t = raw.trim();
    const limit = t === "" ? null : Number(t);
    if (limit !== null && (!Number.isInteger(limit) || limit < 0)) {
      setMsg("Indiquez un nombre entier d'annonces (ou laissez vide pour aucun plafond).");
      return;
    }
    try {
      await save({ data: { companyId, userId, limit } });
      await qc.invalidateQueries({ queryKey: ["catalog-limits", companyId] });
    } catch (e) {
      setMsg(errMsg(e));
    }
  }
  return (
    <div className="mt-3 space-y-3 rounded-lg border p-3 text-sm">
      <div>
        <p className="font-medium">Plafond mensuel par négociateur (catalogue)</p>
        <p className="text-xs text-muted-foreground">
          Nombre maximum d'annonces qu'une personne peut importer chaque mois, tous crédits
          confondus. Vide = pas de plafond. Remis à zéro le 1er du mois.
        </p>
      </div>
      <ul className="space-y-2">
        {q.data.people.map((p) => (
          <li key={p.userId} className="flex flex-wrap items-center gap-2">
            <span className="min-w-40">{p.name}</span>
            <Input
              aria-label={`Plafond mensuel de ${p.name}`}
              inputMode="numeric"
              className="w-28"
              placeholder="Aucun"
              value={draft[p.userId] ?? (p.limit === null ? "" : String(p.limit))}
              onChange={(e) => setDraft((d) => ({ ...d, [p.userId]: e.target.value }))}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void apply(p.userId, draft[p.userId] ?? (p.limit === null ? "" : String(p.limit)))
              }
            >
              Enregistrer
            </Button>
            <span className="text-xs text-muted-foreground">
              {p.used} importée{p.used > 1 ? "s" : ""} ce mois-ci
            </span>
          </li>
        ))}
      </ul>
      {msg && (
        <p role="alert" className="text-destructive">
          {msg}
        </p>
      )}
    </div>
  );
}
