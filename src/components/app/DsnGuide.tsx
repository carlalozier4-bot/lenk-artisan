import { useState } from "react";
import { Copy, Download } from "lucide-react";
import {
  buildDsnSheet,
  DSN_PENALTIES,
  DSN_STEPS,
  dsnPrep,
  type DsnAbsence,
  type DsnIdentity,
  type DsnInput,
  type DsnSlip,
} from "@/lib/dsn";
import { daysUntil } from "@/lib/payroll-dossier";
import { downloadBlob } from "@/lib/ledger-export";
import type { PayrollSettings } from "@/lib/payroll";
import { Button } from "@/components/ui/button";
import { Panel, Status } from "./ui";

const fr = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d: string) => d.split("-").reverse().join("/");

/** Pas à pas de la DSN du mois : montants et identités prêts à transmettre à la personne ou à l'outil qui dépose (LENK OS ne génère pas le fichier DSN). */
export function DsnGuide({
  period,
  employer,
  settings,
  slips,
  absences,
  employees,
  identities,
}: {
  period: string;
  employer: DsnInput["employer"];
  settings: PayrollSettings;
  slips: DsnSlip[];
  absences: DsnAbsence[];
  employees: number;
  identities?: DsnIdentity[];
}) {
  const [copied, setCopied] = useState(""),
    [err, setErr] = useState(""),
    [open, setOpen] = useState(false);
  const today = new Date().toISOString().slice(0, 10),
    input: DsnInput = { period, today, employer, settings, slips, absences, employees, identities },
    p = dsnPrep(input),
    n = daysUntil(p.due, today);
  const copy = async (label: string, v: string) => {
    try {
      await navigator.clipboard.writeText(v);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* presse-papiers indisponible */
    }
  };
  const pdf = async () => {
    setErr("");
    try {
      const b = await buildDsnSheet(p, input);
      downloadBlob(b as BlobPart, `Preparation_DSN_${period}.pdf`, "application/pdf");
    } catch {
      setErr("PDF impossible à générer.");
    }
  };
  const Money = ({ label, v }: { label: string; v: number }) => (
    <button
      type="button"
      onClick={() => void copy(label, v.toFixed(2).replace(".", ","))}
      className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline"
      aria-label={`Copier ${label}`}
    >
      {fr(v)} €<Copy className="h-3 w-3" />
      {copied === label && <span className="text-xs font-normal text-muted-foreground">copié</span>}
    </button>
  );
  return (
    <Panel
      title={`Déclaration sociale nominative (DSN) - paie ${period.slice(5)}/${period.slice(0, 4)}`}
      subtitle="Pas à pas et chiffres prêts à transmettre à la personne ou à l'outil qui dépose la DSN."
      className="mb-6"
      actions={
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? "Replier" : "Déplier la procédure"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => void pdf()}>
            <Download className="mr-1 h-4 w-4" />
            Fiche « Préparation DSN » (PDF)
          </Button>
        </div>
      }
    >
      {!open ? (
        <p className="p-3 text-xs text-muted-foreground">
          Procédure de déclaration repliée : cliquez sur « Déplier la procédure ». À déposer avant
          le {fdate(p.due)}.
        </p>
      ) : (
        <div className="space-y-5 p-4 text-sm">
          {err && (
            <p role="alert" className="text-destructive">
              {err}
            </p>
          )}
          <p>
            À déposer avant le <strong>{fdate(p.due)}</strong>{" "}
            <span className={n <= 5 ? "font-semibold text-warning" : "text-muted-foreground"}>
              ({n < 0 ? `dépassée de ${-n} j` : n === 0 ? "aujourd'hui" : `dans ${n} j`})
            </span>
            , sur net-entreprises.fr, par établissement.
          </p>
          {p.blockers.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3"
            >
              <strong>À régler avant de transmettre :</strong>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {p.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          {p.warnings.length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3">
              <strong>À vérifier :</strong>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {p.warnings.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          <ol className="space-y-3">
            {DSN_STEPS.map((s, k) => (
              <li key={s.t} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {k + 1}
                </span>
                <div>
                  <div className="font-medium">{s.t}</div>
                  <div className="text-muted-foreground">{s.d}</div>
                  {k === 2 && (
                    <div className="mt-2 space-y-3">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b text-left text-muted-foreground">
                              <th className="py-1">Salarié</th>
                              <th>N° sécu</th>
                              <th>Emploi</th>
                              <th className="text-right">Brut</th>
                              <th className="text-right">Net imposable</th>
                              <th className="text-right">PAS</th>
                              <th className="text-right">Net à payer</th>
                              <th>État</th>
                            </tr>
                          </thead>
                          <tbody>
                            {p.employeesRows.length === 0 && (
                              <tr>
                                <td className="py-2 text-muted-foreground" colSpan={8}>
                                  Aucun bulletin ce mois-ci.
                                </td>
                              </tr>
                            )}
                            {p.employeesRows.map((r) => (
                              <tr key={r.name} className="border-b">
                                <td className="py-1">{r.name}</td>
                                <td>{r.ssn || <span className="text-warning">manquant</span>}</td>
                                <td>{r.emploi || "-"}</td>
                                <td className="text-right">
                                  <Money label={`brut ${r.name}`} v={r.gross} />
                                </td>
                                <td className="text-right">
                                  <Money label={`imposable ${r.name}`} v={r.netTaxable} />
                                </td>
                                <td className="text-right">
                                  <Money label={`PAS ${r.name}`} v={r.pas} />
                                </td>
                                <td className="text-right">
                                  <Money label={`net ${r.name}`} v={r.netToPay} />
                                </td>
                                <td>{r.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b text-left text-muted-foreground">
                              <th className="py-1">Cotisation</th>
                              <th className="text-right">Base</th>
                              <th className="text-right">Salarié</th>
                              <th className="text-right">Employeur</th>
                            </tr>
                          </thead>
                          <tbody>
                            {p.contributions.map((c) => (
                              <tr key={c.code + c.label} className="border-b">
                                <td className="py-1">{c.label}</td>
                                <td className="text-right">{fr(c.base)}</td>
                                <td className="text-right">{c.sal ? fr(c.sal) : ""}</td>
                                <td className="text-right">{c.emp ? fr(c.emp) : ""}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  {k === 6 && (
                    <ul className="mt-2 space-y-1">
                      {p.orgs.map((o) => (
                        <li
                          key={o.label}
                          className="flex flex-wrap items-center justify-between gap-2 border-b py-1"
                        >
                          <span>
                            {o.label}
                            <span className="block text-xs text-muted-foreground">{o.hint}</span>
                          </span>
                          <Money label={o.label} v={o.amount} />
                        </li>
                      ))}
                    </ul>
                  )}
                  {k === 7 &&
                    (p.events.length ? (
                      <ul className="mt-2 space-y-1">
                        {p.events.map((x) => (
                          <li
                            key={x.name + x.start}
                            className="flex flex-wrap items-center justify-between gap-2 border-b py-1"
                          >
                            <span>
                              {x.name} - {x.kind} du {fdate(x.start)} au {fdate(x.end)}
                            </span>
                            <Status tone={x.overdue ? "warning" : "info"}>
                              à signaler avant le {fdate(x.deadline)}
                            </Status>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Aucun arrêt de travail saisi ce mois-ci.
                      </p>
                    ))}
                </div>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            {DSN_PENALTIES} Jours fériés non pris en compte dans les dates.
          </p>
        </div>
      )}
    </Panel>
  );
}
