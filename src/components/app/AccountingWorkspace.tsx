import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookCheck, Download, Lock, RefreshCw } from "lucide-react";
import { generateAccounting, getAccounting, validateAccounting } from "@/lib/accounting.functions";
import { round2, validationBlocked, type AccRow } from "@/lib/accounting";
import { buildFecPackage } from "@/lib/fec-package";
import { downloadBlob } from "@/lib/ledger-export";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { movementMatches } from "@/lib/movement-search";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link } from "@tanstack/react-router";
import { ClosingWorkspace } from "./ClosingWorkspace";
import { PayrollDossier } from "./PayrollDossier";
import { DataTable, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { eur } from "@/lib/fmt";

const fdate = (d: string) => d.split("-").reverse().join("/");

/** Comptabilité en partie double (sociétés à l'IS) : écritures générées, balance, validation de l'exercice et export FEC. */
export function AccountingWorkspace({ company }: { company: Company }) {
  const year0 = new Date().getFullYear();
  const [fq, setFq] = useState(""), [year, setYear] = useState(year0), [busy, setBusy] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const read = useServerFn(getAccounting), gen = useServerFn(generateAccounting), val = useServerFn(validateAccounting);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["accounting", company.id, year], queryFn: () => read({ data: { companyId: company.id, year } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["accounting", company.id] });
  const d = q.data;
  const entries = useMemo(() => {
    const m = new Map<number, AccRow[]>(); for (const r of d?.rows ?? []) m.set(r.ecritureNum, [...(m.get(r.ecritureNum) ?? []), r]);
    return [...m.values()];
  }, [d]);
  const shown = useMemo(() => {
    const rows = d?.rows ?? [];
    if (!fq.trim()) return rows;
    const hit = new Set(rows.filter((r) => movementMatches([r.ecritureLib, r.compteNum, r.compteLib, r.auxLib, r.auxNum, r.pieceRef, r.ecritureDate, r.ecritureNum, r.journalCode, r.debit || null, r.credit || null], fq)).map((r) => r.ecritureNum));
    return rows.filter((r) => hit.has(r.ecritureNum));
  }, [d, fq]);
  const totalDebit = round2((d?.rows ?? []).reduce((s, r) => s + r.debit, 0));
  const validated = Boolean(d?.validDate);

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label); setError(""); setNotice("");
    try { setNotice(await fn()); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Action impossible."); } finally { setBusy(""); }
  }
  const generate = () => run("gen", async () => { const r = await gen({ data: { companyId: company.id, year } }); return `${r.entries} écritures recalculées (${r.lines} lignes)${r.doublons ? `, ${r.doublons} saisie(s) manuelle(s) ignorée(s) car déjà présentes sur un relevé` : ""}.`; });
  const early = validationBlocked(year, new Date().toISOString().slice(0, 10));
  const validate = () => { const alerts = d?.report.warnings ?? []; if (!window.confirm(`Valider l'exercice ${year} ? Les écritures seront figées : plus aucune modification ni nouvelle écriture sur cet exercice, et la validation ne peut pas être annulée.${alerts.length ? `\n\n${alerts.length} point(s) à vérifier avant :\n- ${alerts.join("\n- ")}\n\nValider malgré tout ?` : ""}`)) return; void run("val", async () => { const r = await val({ data: { companyId: company.id, year } }); return `Exercice ${year} validé le ${fdate(r.validDate)} (${r.lines} lignes figées).`; }); };
  const exportFec = () => { if (!d) return; const p = buildFecPackage({ rows: d.rows, balance: d.balance, report: d.report, siren: d.siret, company: d.name, year }); downloadBlob(new Uint8Array(p.zip), p.fileName, "application/zip"); setNotice(`${p.fileName} téléchargé : le FEC officiel (.txt), le même fichier en CSV et en Excel, la balance et une notice. Contrôlez le .txt avec l'outil « Test Compta Démat » de l'administration avant tout dépôt.`); };

  if (q.isPending) return <p role="status">Chargement de la comptabilité…</p>;
  if (q.error || !d) return <p role="alert" className="text-sm text-destructive">Comptabilité indisponible.</p>;
  if (!d.societe) return (
    <>
      <PageHeader pole={company.name} title="Comptabilité" />
      <Panel title="Réservée aux sociétés et entreprises individuelles au réel" subtitle="Votre régime actuel : comptabilité simplifiée">
        <div className="space-y-3 p-5 text-sm">
          <p>La comptabilité en partie double avec export FEC s'active quand votre entreprise est paramétrée comme <strong>société à l'IS ou entreprise individuelle au réel</strong>. Les micro-entreprises gardent le livre des recettes et le registre des achats.</p>
          <Button asChild variant="outline"><Link to="/parametres">Modifier le régime fiscal</Link></Button>
        </div>
      </Panel>
    </>
  );
  return (
    <>
      <PageHeader pole={company.name} title="Comptabilité (FEC)" description="Écritures en partie double générées depuis vos factures, dépenses et relevés bancaires."
        actions={<><select aria-label="Exercice" className="native-select w-28" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[year0, year0 - 1, year0 - 2].map((y) => <option key={y}>{y}</option>)}</select>
          <Button variant="outline" disabled={!!busy || validated} onClick={() => void generate()}><RefreshCw />Recalculer maintenant</Button></>} />
      {!validated && <p role="status" className="mb-3 rounded-md border border-border bg-muted/40 p-3 text-sm">{d.auto.error ? <span className="text-destructive">Mise à jour automatique impossible : {d.auto.error}</span> : <>Écritures <strong>tenues automatiquement</strong> : chaque facture, dépense, mouvement de relevé et saisie du livre de comptes est comptabilisé sans action de votre part{d.auto.changed ? " (mises à jour à l'instant)" : ""}.{d.auto.doublons ? ` ${d.auto.doublons} saisie(s) manuelle(s) déjà présente(s) sur un relevé n'ont pas été comptées deux fois.` : ""}</>}</p>}
      {error && <p role="alert" className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-md border border-border p-3 text-sm">{notice}</p>}
      <KpiGrid>
        <Kpi label="Écritures" value={String(entries.length)} />
        <Kpi label="Total débit = total crédit" value={eur(totalDebit)} />
        <Kpi label="En compte d'attente (471)" value={eur(round2(d.rows.filter((r) => r.compteNum === "471000").reduce((s, r) => s + r.debit + r.credit, 0)))} />
        <Kpi label="État de l'exercice" value={validated ? `Validé le ${fdate(d.validDate!)}` : "Provisoire"} />
      </KpiGrid>
      <div className="mt-4 space-y-3">
        {d.report.errors.filter((e) => !(validated === false && e.startsWith("Exercice non validé"))).map((e) => <p key={e} className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{e}</p>)}
        {d.report.warnings.map((w) => <p key={w} className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">{w}</p>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={!!busy || validated || !d.rows.length || !!early} title={early ?? undefined} onClick={validate}><Lock />Valider l'exercice {year}</Button>{early && !validated && <span className="ml-2 text-xs text-muted-foreground">{early}</span>}
        <Button variant="outline" disabled={!validated} onClick={exportFec}><Download />Exporter le dossier FEC {year} (ZIP)</Button>
        {!validated && <span className="self-center text-xs text-muted-foreground">Le FEC s'exporte une fois l'exercice validé (la date de validation y est obligatoire).</span>}
      </div>
      <Tabs defaultValue="ecritures" className="mt-6">
        <TabsList><TabsTrigger value="ecritures">Écritures</TabsTrigger><TabsTrigger value="balance">Balance</TabsTrigger><TabsTrigger value="cloture">Clôture & ouverture</TabsTrigger><TabsTrigger value="paie">Paie & obligations</TabsTrigger><TabsTrigger value="regles">Règles appliquées</TabsTrigger></TabsList>
        <TabsContent value="ecritures"><Panel title={`Journal des écritures ${year}`} subtitle={`${d.rows.length} lignes`}>
          <div className="border-b p-3"><Input type="search" aria-label="Rechercher un mouvement" className="max-w-sm" placeholder="Rechercher : libellé, compte, tiers, montant, date, n°…" value={fq} onChange={(e) => setFq(e.target.value)} />{fq.trim() && <p className="mt-1 text-xs text-muted-foreground">{shown.length} ligne(s) sur {d.rows.length} : une écriture trouvée s’affiche avec toutes ses lignes.</p>}</div>
          <DataTable rows={shown.map((r) => ({ ...r, id: `${r.source}-${r.lineNo}` }))} cols={[
            { key: "n", label: "N°", render: (r) => r.ecritureNum }, { key: "j", label: "Journal", render: (r) => r.journalCode }, { key: "d", label: "Date", render: (r) => fdate(r.ecritureDate) },
            { key: "c", label: "Compte", render: (r) => <span><span className="font-medium">{r.compteNum}</span> <span className="text-muted-foreground">{r.compteLib}{r.auxLib ? ` · ${r.auxLib}` : ""}</span></span> },
            { key: "l", label: "Libellé", render: (r) => r.ecritureLib }, { key: "db", label: "Débit", align: "right", render: (r) => (r.debit ? eur(r.debit) : "") }, { key: "cr", label: "Crédit", align: "right", render: (r) => (r.credit ? eur(r.credit) : "") },
          ]} />
        </Panel></TabsContent>
        <TabsContent value="cloture"><ClosingWorkspace company={company} year={year} locked={validated} /></TabsContent>
        <TabsContent value="paie"><PayrollDossier company={company} year={year} /></TabsContent>
        <TabsContent value="balance"><Panel title="Balance générale" subtitle="Total par compte">
          <DataTable rows={d.balance.map((b) => ({ ...b, id: b.account }))} cols={[{ key: "a", label: "Compte", render: (b) => b.account }, { key: "l", label: "Intitulé", render: (b) => b.label }, { key: "db", label: "Débit", align: "right", render: (b) => eur(b.debit) }, { key: "cr", label: "Crédit", align: "right", render: (b) => eur(b.credit) }, { key: "s", label: "Solde", align: "right", render: (b) => eur(round2(b.debit - b.credit)) }]} />
        </Panel></TabsContent>
        <TabsContent value="regles"><Panel title="Ce que LENK OS écrit, et ce qu'il laisse à l'expert-comptable">
          <div className="space-y-3 p-5 text-sm">
            <p><strong>Tenues automatiquement :</strong> factures émises et avoirs (clients 411, travaux 704, TVA collectée 44571), dépenses et factures de fonctionnement (comptes de charges, TVA déductible 44566, fournisseurs 401), mouvements bancaires (banque 512), saisies manuelles du livre de comptes (espèces en caisse 530, autres modes en banque 512), lettrage des règlements rapprochés, solde bancaire d'ouverture. Les écritures se recalculent à chaque ouverture de la page tant que l'exercice n'est pas validé.</p>
            <p><strong>Comptes spécifiques :</strong> apports et retraits des associés en 455 (société) ou 108 compte de l'exploitant (entreprise individuelle), cotisations URSSAF et retraite en 645, échéances d'emprunt en 164. Une saisie manuelle sans facture ne donne pas droit à une TVA déductible (elle reste à justifier) ; une recette saisie à la main est ventilée au taux de TVA par défaut si vous êtes assujetti.</p>
            <p><strong>Classement des lignes de relevé :</strong> selon l'analyse IA (carburant, assurances…). Sans analyse, la ligne reste en compte d'attente 471. La TVA des lignes de relevé non rapprochées est estimée selon le poste (carburant, énergie, téléphone… à 20 %) si vous êtes assujetti.</p>
            <p><strong>Calculé automatiquement :</strong> amortissements linéaires, échéanciers d'emprunt (capital, intérêts, intérêts courus), paie (écritures issues des bulletins validés dans l'onglet Paie ; estimée depuis le pointage pour les mois non validés : 641100 rémunérations, 645100/645300/647000 charges patronales, 421 net, 442100 PAS, 431 URSSAF, 437 retraite et caisses), stocks et régularisations de fin d'exercice avec extourne, report à nouveau, règlement périodique de la TVA (collectée sur encaissements, autoliquidation, TVA estimée sur les dépenses de relevé sans facture).</p>
            <p><strong>Reste à l'expert-comptable :</strong> validation du fichier et des taux de paie, DSN (non générée par LENK OS), calcul et comptabilisation de l'impôt sur les sociétés, provisions, affectation du résultat par l'assemblée, liasse fiscale, régimes particuliers (TVA sur les débits, exercice décalé). Les montants de stock et de régularisations saisis, la TVA estimée et les durées d'amortissement par défaut sont à contrôler.</p>
            <Status tone="warning">FEC préparé par LENK OS : la société reste responsable de l'exactitude de ses écritures.</Status>
          </div>
        </Panel></TabsContent>
      </Tabs>
    </>
  );
}
