import { useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { PDFDocument } from "pdf-lib";
import { Download, FileText, Plus, ShieldAlert, ShieldCheck, Upload } from "lucide-react";
import { addManualEntry, annulEntry, beginStatement, confirmStatement, finalizeStatement, getImportStatus, listLedger, readStatementPage, setEntryPost, statementUrl } from "@/lib/ledger.functions";
import { MODE_LABEL, PAYMENT_MODES, ledgerCsv, netTotal, quarterly, signed, totalsByCategory, type LedgerEntry, type LedgerKind, type PaymentMode } from "@/lib/ledger";
import { buildLedgerPDF, downloadBlob } from "@/lib/ledger-export";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { autoReconcile } from "@/lib/reconcile.functions";
import { ReconcilePanel } from "./ReconcilePanel";
import { movementMatches } from "@/lib/movement-search";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { startImportCheckout } from "@/lib/ledger-analysis.functions";
import { readAdvancedFinance } from "@/lib/advanced-finance.functions";
import { getAccountantData } from "@/lib/accountant-pack.functions";
import { getAnalysisOverview } from "@/lib/ledger-analysis.functions";
import { buildPackFiles, type PackBank, type PackInput } from "@/lib/accountant-pack";
import { buildZip } from "@/lib/zip";
import { EXPENSE_POSTS, INCOME_POSTS } from "@/lib/account-analysis";
import { AiProgress } from "./AiProgress";
import { AccountAnalysis } from "./AccountAnalysis";
import { AdvancedFinanceWorkspace } from "./AdvancedFinanceWorkspace";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { eur } from "@/lib/fmt";

const fdate = (d: string) => d.split("-").reverse().join("/");
const todayIso = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
const MAX_BYTES = 4_000_000;
const STATUS: Record<string, { tone: "success" | "warning" | "info" | "neutral"; text: string }> = {
  controle_ok: { tone: "success", text: "Soldes concordants" }, confirme: { tone: "success", text: "Confirmé par vous" },
  a_controler: { tone: "warning", text: "À contrôler" }, en_lecture: { tone: "info", text: "Lecture interrompue" },
};
const toDataUrl = (bytes: Uint8Array, mime: string) => {
  let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
};

/** Livre de comptes (livre des recettes, registre des achats, journal bancaire, analyse IA) : écritures chaînées, non modifiables, remplies par la lecture IA des relevés. */
export function LedgerWorkspace({ company }: { company: Company }) {
  const [year, setYear] = useState(new Date().getFullYear());
  const read = useServerFn(listLedger), addFn = useServerFn(addManualEntry), annulFn = useServerFn(annulEntry), postFn = useServerFn(setEntryPost);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<Record<LedgerKind, string>>({ recette: "", achat: "" });
  const beginFn = useServerFn(beginStatement), pageFn = useServerFn(readStatementPage), finalFn = useServerFn(finalizeStatement), confirmFn = useServerFn(confirmStatement), urlFn = useServerFn(statementUrl);
  const autoFn = useServerFn(autoReconcile), importStatusFn = useServerFn(getImportStatus), importCheckoutFn = useServerFn(startImportCheckout);
  const qc = useQueryClient(), key = ["ledger", company.id, year];
  const query = useQuery({ queryKey: key, queryFn: () => read({ data: { companyId: company.id, year } }) });
  const [manual, setManual] = useState<{ kind: LedgerKind; bookedOn: string; label: string; counterparty: string; amount: string; mode: PaymentMode; reference: string } | null>(null);
  const [annul, setAnnul] = useState<{ entry: LedgerEntry; reason: string } | null>(null);
  const [stage, setStage] = useState<{ step: number; page: number; total: number; lines: number } | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [progress, setProgress] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const importStatus = useQuery({ queryKey: ["import-status", company.id], queryFn: () => importStatusFn({ data: { companyId: company.id } }) });
  const data = query.data;
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["ledger", company.id] }), qc.invalidateQueries({ queryKey: ["import-status", company.id] })]);
  const bankFn = useServerFn(readAdvancedFinance), packFn = useServerFn(getAccountantData), analysesFn = useServerFn(getAnalysisOverview);
  async function buildPack(pdfOnly = false) {
    if (!data) return;
    setError(""); setNotice(""); setBusy(true); setProgress("Préparation du dossier de l’expert-comptable…");
    try {
      const [bank, acc, an] = await Promise.all([bankFn({ data: { companyId: company.id } }), packFn({ data: { companyId: company.id, year } }), analysesFn({ data: { companyId: company.id } })]);
      const stmts = data.statements.filter((x) => !x.periodStart || x.periodStart.startsWith(String(year)));
      const originals: { name: string; data: Uint8Array }[] = []; let missed = 0;
      for (const [idx, x] of stmts.entries()) {
        setProgress(`Récupération des relevés d’origine (${idx + 1} sur ${stmts.length})…`);
        try { const r = await fetch((await urlFn({ data: { companyId: company.id, statementId: x.id } })).url); if (!r.ok) throw new Error("fetch"); originals.push({ name: `${String(idx + 1).padStart(2, "0")}_${(x.fileName || "releve").replace(/[^\w.\-]+/g, "_")}`, data: new Uint8Array(await r.arrayBuffer()) }); } catch { missed++; }
      }
      setProgress("Assemblage du dossier…");
      const input: PackInput = { year, generatedAt: new Date().toISOString(), company: acc.company, entries, statements: data.statements, integrity: data.integrity, invoices: acc.invoices, expenses: acc.expenses, bank: { accounts: bank.accounts, transactions: bank.transactions, matches: bank.matches } as unknown as PackBank, analyses: an.analyses.map((a) => ({ statementId: a.statementId, categories: a.categories })) };
      const files = await buildPackFiles(input, pdfOnly ? [] : originals);
      if (pdfOnly) { downloadBlob(new Uint8Array(files.find((f) => f.name.endsWith(".pdf"))!.data), `synthese-expert-comptable-${year}.pdf`, "application/pdf"); setNotice(`Synthèse PDF de l’exercice ${year} téléchargée.`); return; }
      const zip = buildZip(files);
      downloadBlob(new Uint8Array(zip), `dossier-expert-comptable-${year}.zip`, "application/zip");
      setNotice(`Dossier de l’exercice ${year} téléchargé (synthèse et 7 documents PDF, tableaux CSV, ${originals.length} relevé${originals.length > 1 ? "s" : ""} d’origine).${missed ? ` ${missed} original${missed > 1 ? "aux" : ""} n’a pas pu être récupéré : ajoutez-le à la main.` : ""}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Dossier impossible à générer."); } finally { setBusy(false); setProgress(""); }
  }
  async function buyImport() { setError(""); try { const r = await importCheckoutFn(); if (r.url) window.location.href = r.url; } catch (err) { setError(err instanceof Error ? err.message : "Paiement indisponible."); } }

  async function submitManual(e: FormEvent) {
    e.preventDefault(); if (!manual) return;
    setBusy(true); setError("");
    try {
      await addFn({ data: { companyId: company.id, kind: manual.kind, bookedOn: manual.bookedOn, label: manual.label, counterparty: manual.counterparty, amountTtc: Number(manual.amount.replace(",", ".")), paymentMode: manual.mode, reference: manual.reference } });
      await refresh(); setManual(null); setNotice("Écriture enregistrée. Elle ne pourra plus être modifiée, seulement annulée avec un motif.");
    } catch (err) { setError(err instanceof Error ? err.message : "Écriture refusée."); } finally { setBusy(false); }
  }
  async function submitAnnul(e: FormEvent) {
    e.preventDefault(); if (!annul) return;
    setBusy(true); setError("");
    try { await annulFn({ data: { companyId: company.id, entryId: annul.entry.id, reason: annul.reason } }); await refresh(); await qc.invalidateQueries({ queryKey: ["accounting", company.id] }); setAnnul(null); setNotice("Contre-passation enregistrée : l’écriture d’origine reste visible dans le livre, l’écriture inverse est ajoutée."); }
    catch (err) { setError(err instanceof Error ? err.message : "Annulation refusée."); } finally { setBusy(false); }
  }

  async function importFile(file: File) {
    setError(""); setNotice(""); setBusy(true);
    try {
      if (file.size > MAX_BYTES) throw new Error("Fichier trop lourd : 4 Mo maximum.");
      const bytes = new Uint8Array(await file.arrayBuffer()), isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
      const mime = isPdf ? "application/pdf" : file.type;
      if (!isPdf && !["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new Error("Format non pris en charge : PDF, PNG, JPEG ou WebP.");
      setProgress("Conservation de l’original…"); setStage({ step: 0, page: 0, total: 0, lines: 0 });
      const st = await beginFn({ data: { companyId: company.id, fileName: file.name, dataUrl: toDataUrl(bytes, mime) } });
      const src = isPdf ? await PDFDocument.load(bytes, { ignoreEncryption: true }) : null;
      let added = 0, dup = 0, skipped = 0;
      setStage({ step: 1, page: 0, total: st.pageCount, lines: 0 });
      for (let p = 1; p <= st.pageCount; p++) {
        if (st.pagesRead.includes(p)) continue;
        setProgress(`Lecture de la page ${p} sur ${st.pageCount}…`); setStage({ step: 1, page: p, total: st.pageCount, lines: added + dup });
        let pageUrl: string;
        if (src) { const one = await PDFDocument.create(); const [cp] = await one.copyPages(src, [p - 1]); one.addPage(cp!); pageUrl = toDataUrl(await one.save(), "application/pdf"); }
        else pageUrl = toDataUrl(bytes, mime);
        let res: Awaited<ReturnType<typeof pageFn>> | null = null, last: unknown;
        for (let attempt = 0; attempt < 2 && !res; attempt++) { try { res = await pageFn({ data: { companyId: company.id, statementId: st.id, page: p, dataUrl: pageUrl } }); } catch (err) { last = err; } }
        if (!res) throw new Error(`${last instanceof Error ? last.message : "Lecture impossible"} Redéposez le même fichier pour reprendre à la page ${p}.`);
        added += res.inserted; dup += res.duplicates; skipped += res.skipped; setStage({ step: 1, page: p, total: st.pageCount, lines: added + dup });
      }
      setProgress("Contrôle des soldes…"); setStage({ step: 2, page: st.pageCount, total: st.pageCount, lines: added + dup });
      const fin = await finalFn({ data: { companyId: company.id, statementId: st.id } });
      // Rapprochement automatique des seuls cas sûrs (montant exact + n° de facture dans le libellé) ; le reste est proposé dans l’onglet « Journal bancaire & rapprochement ».
      let auto = 0;
      try { auto = (await autoFn({ data: { companyId: company.id } })).done; } catch { /* les propositions restent disponibles à la main */ }
      await qc.invalidateQueries({ predicate: (x) => x.queryKey.includes(company.id) });
      await refresh();
      setNotice(fin.status === "controle_ok" ? `Relevé lu : ${added} opération${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}${dup ? `, ${dup} déjà présente${dup > 1 ? "s" : ""}` : ""}. Les soldes concordent.${auto ? ` ${auto} rapprochement${auto > 1 ? "s" : ""} sûr${auto > 1 ? "s" : ""} validé${auto > 1 ? "s" : ""} automatiquement.` : ""}`
        : `Relevé lu : ${added} opération${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}. Les soldes ne concordent pas${fin.diff !== null ? ` (écart de ${eur(fin.diff)})` : " ou sont absents"}${skipped ? `, ${skipped} ligne${skipped > 1 ? "s" : ""} illisible${skipped > 1 ? "s" : ""}` : ""} : comparez avec l’original dans l’onglet Relevés, puis confirmez ou annulez les écritures fausses.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Import impossible."); await refresh(); }
    finally { setBusy(false); setProgress(""); setStage(null); if (fileRef.current) fileRef.current.value = ""; }
  }
  async function openOriginal(id: string) { try { window.open((await urlFn({ data: { companyId: company.id, statementId: id } })).url, "_blank", "noopener"); } catch (err) { setError(err instanceof Error ? err.message : "Lien indisponible."); } }
  async function confirm(id: string) {
    if (!window.confirm("Confirmez-vous avoir comparé ces écritures avec le relevé original et qu’elles sont conformes ? Cette confirmation est enregistrée et définitive.")) return;
    try { await confirmFn({ data: { companyId: company.id, statementId: id } }); await refresh(); setNotice("Relevé confirmé."); } catch (err) { setError(err instanceof Error ? err.message : "Confirmation refusée."); }
  }

  // Le « livre des recettes » est un document de la micro-entreprise ; une EI au réel ou une société tient une comptabilité complète : même écran, nommé « Encaissements ».
  const recettesLabel = String(company.tax_regime ?? "").startsWith("micro") ? "Livre des recettes" : "Encaissements", recettesFile = recettesLabel === "Encaissements" ? "encaissements" : "livre-recettes";
  const meta = { company: company.name, siret: String((company as unknown as Record<string, unknown>)["siret"] ?? ""), ok: data?.integrity.ok ?? true, brokenSeq: data?.integrity.brokenSeq ?? null, count: data?.integrity.count ?? 0, lastHash: data?.integrity.lastHash ?? "" , recettesLabel};
  async function exportPdf(kind: LedgerKind) { downloadBlob(new Uint8Array(await buildLedgerPDF(entries, kind, year, meta)), `${kind === "recette" ? recettesFile : "registre-achats"}-${year}.pdf`, "application/pdf"); }
  const exportCsv = (kind: LedgerKind) => downloadBlob(ledgerCsv(entries, kind, year, meta), `${kind === "recette" ? recettesFile : "registre-achats"}-${year}.csv`, "text/csv;charset=utf-8");
  async function changePost(e: LedgerEntry, post: string) {
    setError(""); setNotice("");
    try { await postFn({ data: { companyId: company.id, entryId: e.id, post } }); await qc.invalidateQueries({ queryKey: ["ledger", company.id] }); await qc.invalidateQueries({ queryKey: ["accounting", company.id] }); setNotice(post ? `Écriture n° ${e.seq} classée : ${post}.` : `Catégorie retirée de l’écriture n° ${e.seq}.`); }
    catch (err) { setError(err instanceof Error ? err.message : "Catégorie non enregistrée."); }
  }
  const qs = quarterly(entries, year);
  const years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);

  const encaissees = (data?.encaissees ?? []).filter((i) => movementMatches([i.number, i.client, i.date, i.ttc], search));
  const encaisseesPanel = (
    <Panel title="Factures clients encaissées" subtitle={`${(data?.encaissees ?? []).length} facture(s) en ${year} : « Rapprochée » = retrouvée sur le relevé bancaire`} className="mt-6">
      <DataTable rows={encaissees} cols={[
        { key: "d", label: "Date", render: (i) => fdate(i.date) },
        { key: "n", label: "Facture", render: (i) => i.number || "—" },
        { key: "c", label: "Client", render: (i) => i.client || "—" },
        { key: "t", label: "TTC", align: "right", render: (i) => eur(i.ttc) },
        { key: "r", label: "Encaissé", align: "right", render: (i) => eur(i.received) },
        { key: "s", label: "Banque", render: (i) => i.matched ? <Status tone="success">Rapprochée</Status> : <Status tone="warning">Marquée payée, sans mouvement</Status> },
      ]} />
    </Panel>
  );
  const purchases = (data?.purchases ?? []).filter((p) => movementMatches([p.label, p.supplier, p.category, p.date, p.ht, p.ttc], search));
  const purchasesPanel = (
    <Panel title="Dépenses saisies (factures d’achat)" subtitle={`${(data?.purchases ?? []).length} dépense(s) en ${year} : « Payée » = rapprochée d’un mouvement bancaire`} className="mt-6">
      <DataTable rows={purchases} cols={[
        { key: "d", label: "Date", render: (p) => fdate(p.date) },
        { key: "f", label: "Fournisseur", render: (p) => p.supplier || "—" },
        { key: "l", label: "Désignation", render: (p) => p.label },
        { key: "c", label: "Catégorie", render: (p) => p.category || "—" },
        { key: "h", label: "HT", align: "right", render: (p) => eur(p.ht) },
        { key: "v", label: "TVA", align: "right", render: (p) => eur(p.vat) },
        { key: "t", label: "TTC", align: "right", render: (p) => eur(p.ttc) },
        { key: "s", label: "Paiement", render: (p) => (p.matched ? <Status tone="success">Payée</Status> : <Status tone="warning">Non rapprochée</Status>) },
      ]} />
      <p className="p-3 text-xs text-muted-foreground">Ces dépenses viennent de l’écran Dépenses et ne sont pas des lignes de relevé : elles ne modifient pas le livre chaîné ci-dessus.</p>
    </Panel>
  );
  const table = (kind: LedgerKind) => (
    <Panel title={kind === "recette" ? recettesLabel : "Registre des achats"} subtitle="Dans l’ordre d’enregistrement, sans possibilité de modification ni de suppression"
      actions={<span className="flex gap-2"><Button size="sm" variant="outline" onClick={() => exportCsv(kind)}><Download />Tableur</Button><Button size="sm" variant="outline" onClick={() => void exportPdf(kind)}><FileText />PDF</Button></span>}>
      {(() => { const cats = totalsByCategory(entries, kind), f = catFilter[kind]; return (
        <div className="space-y-3 border-b p-3">
          <div className="flex flex-wrap items-end gap-3">
            <div><Label htmlFor={`search-${kind}`}>Rechercher un mouvement</Label><Input id={`search-${kind}`} className="mt-1 w-64" type="search" placeholder="Libellé, montant, date, n°…" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <div><Label htmlFor={`cat-${kind}`}>Catégorie</Label><select id={`cat-${kind}`} className="native-select mt-1" value={f} onChange={(e) => setCatFilter({ ...catFilter, [kind]: e.target.value })}><option value="">Toutes</option>{cats.map((c) => <option key={c.post} value={c.post}>{c.post} ({c.count})</option>)}</select></div>
            {cats.some((c) => c.post === "Non classé") && <span className="text-xs text-warning">{cats.find((c) => c.post === "Non classé")?.count} ligne(s) à classer : choisissez leur catégorie dans la colonne ci-dessous.</span>}
          </div>
          <details className="text-sm"><summary className="cursor-pointer font-medium">Total par catégorie ({cats.length})</summary>
            <table className="mt-2 w-full max-w-xl text-sm"><tbody>{cats.map((c) => <tr key={c.post} className="border-t"><td className="py-1 pr-3">{c.post}</td><td className="py-1 pr-3 text-right text-muted-foreground">{c.count}</td><td className="py-1 text-right">{eur(c.total)}</td></tr>)}</tbody></table></details>
        </div>); })()}
      <DataTable rows={entries.filter((e) => e.kind === kind && (!catFilter[kind] || (e.post || "Non classé") === catFilter[kind]) && movementMatches([e.label, e.reason, e.post, e.bookedOn, e.seq, e.correctionSeq, e.amountTtc, e.paymentMode ? MODE_LABEL[e.paymentMode] : "", e.hash.slice(0, 8)], search))} cols={[
        { key: "n", label: "N°", render: (e) => e.seq },
        { key: "d", label: "Date", render: (e) => fdate(e.bookedOn) },
        { key: "l", label: "Libellé", render: (e) => e.entryType === "annulation"
          ? <span className="text-destructive"><span className="block font-medium">Annulation de l’écriture n° {e.correctionSeq ?? "?"}</span><span className="text-xs">{e.reason}</span></span>
          : <span><span className={`block ${e.annulledBySeq ? "text-muted-foreground line-through" : ""}`}>{e.label}</span>{e.annulledBySeq ? <span className="mt-1 block"><Status tone="neutral">Corrigée par l’écriture n° {e.annulledBySeq}</Status></span> : <Button type="button" size="sm" variant="outline" className="mt-1 h-7 text-xs" onClick={() => { setError(""); setAnnul({ entry: e, reason: "" }); }}>Corriger (contre-passer)</Button>}<span className="text-xs text-muted-foreground">{e.source === "releve_ia" ? "Relevé lu par IA" : "Saisie manuelle"}{e.statementStatus === "a_controler" ? " · à contrôler" : ""}{e.reference ? ` · réf. ${e.reference}` : ""}{e.counterparty ? ` · ${e.counterparty}` : ""}</span></span> },
        { key: "p", label: "Catégorie", render: (e) => e.entryType === "annulation" ? <span className="text-xs text-muted-foreground">{e.post || "—"}</span> : e.annulledBySeq ? <span className="text-xs text-muted-foreground">{e.post || "—"}</span> : (
          <select aria-label={`Catégorie de l’écriture ${e.seq}`} className="native-select max-w-[15rem] text-xs" value={e.post} onChange={(ev) => void changePost(e, ev.target.value)}>
            <option value="">{e.post ? "— Aucune —" : "À classer…"}</option>{(kind === "recette" ? INCOME_POSTS : EXPENSE_POSTS).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>) },
        { key: "r", label: "Rapprochement", render: (e) => !e.matchLabel ? <span className="text-xs text-muted-foreground">—</span> : e.matchLabel === "À rapprocher" ? <Status tone="warning">À rapprocher</Status> : <span className="text-xs text-primary">{e.matchLabel}</span> },
        { key: "m", label: "Mode", render: (e) => (e.paymentMode ? MODE_LABEL[e.paymentMode] : "—") },
        { key: "a", label: "Montant TTC", align: "right", render: (e) => <span className={e.entryType === "annulation" ? "text-destructive" : ""}>{eur(signed(e))}</span> },
        { key: "h", label: "Empreinte", render: (e) => <code className="text-[10px] text-muted-foreground" title={e.hash}>{e.hash.slice(0, 8)}</code> },
      ]} />
    </Panel>
  );

  return (
    <>
      <PageHeader pole="Facturation & Trésorerie" title="Livre de comptes" description="Les écritures sont enchaînées et ne peuvent être ni modifiées ni supprimées : une erreur se corrige par une annulation motivée, visible dans le livre et dans les exports."
        actions={<span className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => fileRef.current?.click()}><Upload />Importer un relevé</Button>
          <Button variant="outline" onClick={() => { setError(""); setManual({ kind: "recette", bookedOn: todayIso(), label: "", counterparty: "", amount: "", mode: "especes", reference: "" }); }}><Plus />Écriture manuelle</Button>
          <Button variant="outline" disabled={busy || !data} onClick={() => void buildPack()}><FileText />Dossier expert-comptable (ZIP)</Button>
          <Button variant="outline" disabled={busy || !data} onClick={() => void buildPack(true)}><FileText />Synthèse PDF seule</Button>
        </span>} />
      <input ref={fileRef} type="file" className="sr-only" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); }} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div><Label htmlFor="lg-year">Année</Label><select id="lg-year" className="native-select mt-1 w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
        {data && (data.integrity.ok
          ? <Status tone="success"><ShieldCheck className="h-3 w-3" />Chaîne vérifiée : {data.integrity.count} écriture{data.integrity.count > 1 ? "s" : ""}, aucune rupture</Status>
          : <Status tone="danger"><ShieldAlert className="h-3 w-3" />Anomalie : rupture de la chaîne à l’écriture n° {data.integrity.brokenSeq}</Status>)}
      </div>
      {progress && stage && <AiProgress title="Relevé importé : l’IA le lit et l’enregistre dans le livre" active={stage.step}
        steps={[{ label: "Relevé reçu et original conservé" }, { label: "Lecture des opérations par l’IA", detail: stage.total ? `page ${Math.max(1, stage.page)} sur ${stage.total}` : "" }, { label: "Contrôle des soldes et chaînage des écritures" }]}
        percent={stage.step === 0 ? 8 : stage.step === 1 ? 10 + Math.round(((Math.max(0, stage.page - 1) + 0.5) / Math.max(1, stage.total)) * 75) : 92}
        live={stage.lines ? `${stage.lines} opération${stage.lines > 1 ? "s" : ""} reconnue${stage.lines > 1 ? "s" : ""} jusqu’ici` : undefined} />}
      {notice && !progress && <p role="status" className="mb-3 rounded-md border border-border p-3 text-sm">{notice}</p>}
      {error && !manual && !annul && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      <KpiGrid>
        <Kpi label={`Recettes ${year} (net)`} value={eur(netTotal(entries, "recette"))} />
        <Kpi label={`Achats ${year} (net)`} value={eur(netTotal(entries, "achat"))} />
        {qs.map((q) => <Kpi key={q.quarter} label={`T${q.quarter} : recettes / achats`} value={`${eur(q.recettes)} / ${eur(q.achats)}`} />)}
      </KpiGrid>
      <Tabs defaultValue="recettes" className="mt-6">
        <TabsList className="mb-4"><TabsTrigger value="recettes">{recettesLabel}</TabsTrigger><TabsTrigger value="achats">Achats & dépenses</TabsTrigger><TabsTrigger value="releves">Relevés importés</TabsTrigger><TabsTrigger value="banque">Journal bancaire & rapprochement</TabsTrigger></TabsList>
        <TabsContent value="recettes">{query.isPending ? <p>Chargement…</p> : query.error ? <p role="alert">Livre indisponible.</p> : <>{table("recette")}{encaisseesPanel}</>}</TabsContent>
        <TabsContent value="achats">{query.isPending ? <p>Chargement…</p> : query.error ? <p role="alert">Registre indisponible.</p> : <>{table("achat")}{purchasesPanel}</>}</TabsContent>
        <TabsContent value="releves">
          <p className="mb-3 text-xs text-muted-foreground">Déposez le relevé en PDF (de préférence) ou en photo, 4 Mo maximum. 2 relevés sont offerts à l’inscription ; au-delà, un pack de 12 imports coûte 9 €. Cela ne touche pas à vos lectures de factures. Les crédits entrent dans le livre des recettes, les débits dans le registre des achats. Un crédit qui n’est pas une recette (apport, prêt, virement entre vos comptes) doit être annulé avec un motif.</p>
          {importStatus.data && (() => { const i = importStatus.data, left = Math.max(0, i.included - i.used) + i.credits; return (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3 text-sm">
              <span><strong>{Math.min(i.used, i.included)} sur {i.included}</strong> relevés offerts à l’inscription utilisés{i.credits > 0 ? ` · ${i.credits} import${i.credits > 1 ? "s" : ""} supplémentaire${i.credits > 1 ? "s" : ""} acheté${i.credits > 1 ? "s" : ""}` : ""}. {left < 1 ? "Un pack de 12 imports : 9 €." : "Au-delà, 12 imports pour 9 €."}</span>
              <Button size="sm" variant="outline" onClick={() => void buyImport()}>Acheter 12 imports · 9 €</Button>
            </div>); })()}
          <Panel title="Relevés">
            <DataTable rows={data?.statements ?? []} cols={[
              { key: "f", label: "Fichier", render: (s) => <span><span className="block font-medium">{s.fileName || "Relevé"}</span><span className="text-xs text-muted-foreground">{s.bank}{s.periodStart ? ` · du ${fdate(s.periodStart)}${s.periodEnd ? ` au ${fdate(s.periodEnd)}` : ""}` : ""} · importé le {new Date(s.createdAt).toLocaleDateString("fr-FR")}</span></span> },
              { key: "l", label: "Lignes", align: "right", render: (s) => <span title={`${s.duplicates} déjà présentes, ${s.skipped} illisibles`}>{s.lines}{s.skipped ? ` (+${s.skipped} illisibles)` : ""}</span> },
              { key: "b", label: "Soldes", render: (s) => s.opening === null || s.closing === null ? "—" : `${eur(s.opening)} → ${eur(s.closing)}` },
              { key: "s", label: "État", render: (s) => <Status tone={STATUS[s.status]?.tone ?? "neutral"}>{STATUS[s.status]?.text ?? s.status}{s.status === "a_controler" && s.diff !== null ? ` (écart ${eur(s.diff)})` : ""}</Status> },
              { key: "a", label: "", align: "right", render: (s) => <span className="inline-flex gap-1"><Button size="sm" variant="outline" onClick={() => void openOriginal(s.id)}>Original</Button>{s.status === "a_controler" && <Button size="sm" onClick={() => void confirm(s.id)}>Confirmer</Button>}</span> },
            ]} />
          </Panel>
        </TabsContent>
        <TabsContent value="banque"><ReconcilePanel company={company} /><AdvancedFinanceWorkspace company={company} mode="bank" embedded /></TabsContent>
      </Tabs>

      <AccountAnalysis companyId={company.id} statements={(data?.statements ?? []).map((s) => ({ id: s.id, fileName: s.fileName, bank: s.bank, periodStart: s.periodStart, periodEnd: s.periodEnd, lines: s.lines, status: s.status }))} />

      <Dialog open={!!manual} onOpenChange={(o) => { if (!o && !busy) setManual(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Écriture manuelle</DialogTitle><DialogDescription>Pour un paiement qui ne passe pas par le compte (espèces, chèque non encore encaissé). Une fois enregistrée, l’écriture ne peut plus être modifiée.</DialogDescription></DialogHeader>
          {manual && (
            <form onSubmit={submitManual} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="lm-kind">Nature</Label><select id="lm-kind" className="native-select mt-1" value={manual.kind} onChange={(e) => setManual({ ...manual, kind: e.target.value as LedgerKind })}><option value="recette">Recette (encaissement)</option><option value="achat">Achat (paiement)</option></select></div>
                <div><Label htmlFor="lm-date">Date</Label><Input id="lm-date" type="date" required max={todayIso()} value={manual.bookedOn} onChange={(e) => setManual({ ...manual, bookedOn: e.target.value })} className="mt-1" /></div>
              </div>
              <div><Label htmlFor="lm-label">Libellé</Label><Input id="lm-label" required minLength={2} value={manual.label} onChange={(e) => setManual({ ...manual, label: e.target.value })} className="mt-1" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label htmlFor="lm-cp">Client ou fournisseur</Label><Input id="lm-cp" value={manual.counterparty} onChange={(e) => setManual({ ...manual, counterparty: e.target.value })} className="mt-1" /></div>
                <div><Label htmlFor="lm-ref">N° de facture ou de pièce</Label><Input id="lm-ref" value={manual.reference} onChange={(e) => setManual({ ...manual, reference: e.target.value })} className="mt-1" /></div>
                <div><Label htmlFor="lm-amt">Montant TTC (€)</Label><Input id="lm-amt" inputMode="decimal" required value={manual.amount} onChange={(e) => setManual({ ...manual, amount: e.target.value })} className="mt-1" /></div>
                <div><Label htmlFor="lm-mode">Mode de paiement</Label><select id="lm-mode" className="native-select mt-1" value={manual.mode} onChange={(e) => setManual({ ...manual, mode: e.target.value as PaymentMode })}>{PAYMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select></div>
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer définitivement"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!annul} onOpenChange={(o) => { if (!o && !busy) setAnnul(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Corriger l’écriture n° {annul?.entry.seq} (contre-passation)</DialogTitle><DialogDescription>Rien n’est supprimé : l’écriture reste dans le livre, barrée, et une écriture inverse s’ajoute avec votre motif. Les deux apparaissent dans les exports et dans la comptabilité : en cas de contrôle, on voit ce qui s’est passé. Pour une écriture à refaire autrement, passez la contre-passation puis saisissez la bonne écriture.</DialogDescription></DialogHeader>
          {annul && (
            <form onSubmit={submitAnnul} className="space-y-3">
              <p className="rounded-md border border-border p-3 text-sm">{fdate(annul.entry.bookedOn)} · {annul.entry.label} · <strong>{eur(annul.entry.amountTtc)}</strong></p>
              <div><Label htmlFor="an-reason">Motif (obligatoire)</Label><Input id="an-reason" required minLength={10} value={annul.reason} onChange={(e) => setAnnul({ ...annul, reason: e.target.value })} placeholder="Ex. virement entre mes deux comptes, pas une recette" className="mt-1" /></div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" variant="destructive" disabled={busy || annul.reason.trim().length < 10}>{busy ? "Enregistrement…" : "Passer l’écriture inverse"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
