import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Trash2 } from "lucide-react";
import { ImmoPayExtras } from "./ImmoPayExtras";
import {
  deleteAbsence,
  deleteDraftPayslip,
  generatePayslips,
  getPayroll,
  reopenPayslip,
  saveAbsence,
  saveEmployeePayProfile,
  savePayrollSettings,
  validatePayslip,
} from "@/lib/payroll.functions";
import {
  ABSENCE_LABEL,
  ADJUSTMENT_KIND_LABEL,
  CATEGORY_LABEL,
  ratesFor,
  type AbsenceKind,
  type Adjustment,
  type AdjustmentKind,
  type Category,
  type Payslip,
  type PayrollSettings,
} from "@/lib/payroll";
import { buildPayslipPdf } from "@/lib/payslip-pdf";
import { downloadBlob } from "@/lib/ledger-export";
import type { Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { DsnGuide } from "./DsnGuide";
import { PayrollGuide } from "./PayrollGuide";

const fr = (n: number) =>
  n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fdate = (d: string) => d.split("-").reverse().join("/");
const num = (s: string) => Number(s.replace(",", ".")) || 0;
const inp = "native-select w-full";
const Hint = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-1 text-xs text-muted-foreground">{children}</p>
);
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="text-sm">
    {label}
    <div className="mt-1.5">{children}</div>
  </label>
);
const today = new Date(),
  defaultPeriod = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

export function PayrollWorkspace({ company }: { company: Company }) {
  const [notice, setNotice] = useState(""),
    [period, setPeriod] = useState(defaultPeriod),
    [open, setOpen] = useState<string | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const read = useServerFn(getPayroll),
    gen = useServerFn(generatePayslips),
    val = useServerFn(validatePayslip),
    reo = useServerFn(reopenPayslip),
    del = useServerFn(deleteDraftPayslip);
  const saveSet = useServerFn(savePayrollSettings),
    saveProf = useServerFn(saveEmployeePayProfile),
    saveAbs = useServerFn(saveAbsence),
    delAbs = useServerFn(deleteAbsence),
    qc = useQueryClient();
  const q = useQuery({
    queryKey: ["payroll", company.id, period],
    queryFn: () => read({ data: { companyId: company.id, period } }),
  });
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["payroll", company.id] });
    await qc.invalidateQueries({ queryKey: ["accounting", company.id] });
  };
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  };
  const [abs, setAbs] = useState({
    employeeId: "",
    kind: "conge_paye" as AbsenceKind,
    start: "",
    end: "",
    days: "",
    maintien: "0",
    note: "",
  });
  const [prof, setProf] = useState<{
    id: string;
    category: Category;
    emploi: string;
    coefficient: string;
    hireDate: string;
    pasRate: string;
    ssn: string;
    weeklyHours: string;
    primeAssiduite: string;
    contract: "cdi" | "cdd" | "apprenti" | "professionnalisation";
    adjustments: Adjustment[];
  } | null>(null);
  const [adj, setAdj] = useState<{
    period: string;
    label: string;
    amount: string;
    kind: AdjustmentKind;
  }>({ period: "", label: "", amount: "", kind: "soumis" });
  const [set, setSet] = useState<PayrollSettings | null>(null),
    auto = useRef(new Set<string>());
  // Automatisme : à l'ouverture d'un mois écoulé ou en cours, les brouillons sont préparés sans clic (jamais validés automatiquement).
  useEffect(() => {
    const d0 = q.data;
    if (!d0 || period > defaultPeriod) return;
    const key = `${company.id}:${period}`;
    if (auto.current.has(key)) return;
    if (d0.employees.some((e) => e.payslip) || !d0.employees.some((e) => (e.live?.gross ?? 0) > 0))
      return;
    auto.current.add(key);
    void run(() => gen({ data: { companyId: company.id, period } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data, period]);

  if (q.isPending) return <p role="status">Chargement de la paie…</p>;
  if (q.error || !q.data)
    return (
      <p role="alert" className="text-sm text-destructive">
        La paie n'a pas pu être chargée.
      </p>
    );
  const d = q.data,
    settings = set ?? d.settings;
  const slipOf = (
    e: (typeof d.employees)[number],
  ): { s: Payslip; status: "live" | "draft" | "validated" } | null =>
    e.payslip?.status === "validated"
      ? { s: e.payslip.snapshot, status: "validated" }
      : e.payslip
        ? { s: e.payslip.snapshot, status: "draft" }
        : e.live
          ? { s: e.live, status: "live" }
          : null;
  const rows = d.employees.map((e) => ({ e, x: slipOf(e) }));
  const tot = rows.reduce(
    (t, r) => ({
      gross: t.gross + (r.x?.s.gross ?? 0),
      net: t.net + (r.x?.s.netToPay ?? 0),
      cost: t.cost + (r.x?.s.employerCost ?? 0),
      ok: t.ok + (r.x?.status === "validated" ? 1 : 0),
    }),
    { gross: 0, net: 0, cost: 0, ok: 0 },
  );
  const pdf = async (s: Payslip, status: "draft" | "validated", name: string) => {
    try {
      const b = await buildPayslipPdf(s, status);
      downloadBlob(
        b as BlobPart,
        `Bulletin_${s.period}_${name.replace(/\W+/g, "_")}.pdf`,
        "application/pdf",
      );
    } catch {
      setError("PDF impossible à générer.");
    }
  };
  const sel = rows.find((r) => r.e.id === open);

  return (
    <div>
      <PageHeader
        pole="Facturation & Trésorerie"
        title="Paie"
        description="Bulletins de paie calculés depuis le pointage, les congés et les arrêts. Vous contrôlez et validez ; le comptable n'a plus qu'à vérifier."
        actions={
          <input
            type="month"
            aria-label="Mois de paie"
            className="native-select"
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              setOpen(null);
            }}
          />
        }
      />
      {error && (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-3 rounded border bg-muted/50 px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      {(() => {
        const rs = ratesFor(period, d.rateSets);
        return (
          <div
            role="note"
            className={`mb-4 rounded-lg border p-3 text-sm ${rs.stale ? "border-destructive/50 bg-destructive/10" : "bg-muted/40"}`}
          >
            <strong>Taux appliqués :</strong> {rs.set.label} (à jour au {fdate(rs.set.verifiedOn)}).
            Plafond de la Sécurité sociale (PASS) : {fr(rs.set.r.passMonthly)} €/mois, seuil au-delà
            duquel certaines cotisations changent · SMIC : {fr(rs.set.r.smicHourly)} €/h.
            {rs.stale && (
              <>
                {" "}
                <strong>
                  Les taux {period.slice(0, 4)} sont en cours de mise à jour : la validation des
                  bulletins sera disponible dès leur publication.
                </strong>
              </>
            )}
          </div>
        );
      })()}
      <KpiGrid>
        <Kpi label="Salaires bruts" value={`${fr(tot.gross)} €`} />
        <Kpi label="Net à payer" value={`${fr(tot.net)} €`} />
        <Kpi label="Coût employeur" value={`${fr(tot.cost)} €`} />
        <Kpi
          label="Bulletins validés"
          value={`${tot.ok} / ${rows.filter((r) => r.x && r.x.s.gross > 0).length}`}
        />
      </KpiGrid>
      <ImmoPayExtras companyId={company.id} period={period} />
      <PayrollGuide />
      <Panel
        title={`Bulletins ${period.slice(5)}/${period.slice(0, 4)}`}
        subtitle="« Calcul en direct » = non enregistré ; « Calculer » enregistre les brouillons."
        actions={
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const r = await gen({ data: { companyId: company.id, period } });
                setNotice(
                  r.generated
                    ? `${r.generated} bulletin${r.generated > 1 ? "s" : ""} calculé${r.generated > 1 ? "s" : ""} (brouillon) : cliquez sur « Détail » pour contrôler puis valider.`
                    : "Aucun bulletin créé : renseignez d’abord le salaire mensuel brut fixe dans la fiche du salarié (Salariés), ou reportez une commission.",
                );
              })
            }
          >
            Calculer les bulletins du mois
          </Button>
        }
        className="mb-6"
      >
        {!rows.length ? (
          <p className="p-4 text-sm text-muted-foreground">
            Aucun salarié. Ajoutez-en dans « Salariés ».
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="p-3">Salarié</th>
                  <th className="p-3 text-right">Heures / jours</th>
                  <th className="p-3 text-right">Brut</th>
                  <th className="p-3 text-right">Net à payer</th>
                  <th className="p-3">Statut</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, x }) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="p-3 font-medium">{e.name}</td>
                    <td className="p-3 text-right">{x ? `${x.s.hoursWorked} ${x.s.unit}` : "-"}</td>
                    <td className="p-3 text-right">{x ? fr(x.s.gross) : "-"}</td>
                    <td className="p-3 text-right">{x ? fr(x.s.netToPay) : "-"}</td>
                    <td className="p-3">
                      {x ? (
                        <Status
                          tone={
                            x.status === "validated"
                              ? "success"
                              : x.status === "draft"
                                ? "info"
                                : "warning"
                          }
                        >
                          {x.status === "validated"
                            ? "Validé"
                            : x.status === "draft"
                              ? "Brouillon"
                              : "Calcul en direct"}
                        </Status>
                      ) : (
                        "-"
                      )}
                      {x && x.s.warnings.length > 0 && (
                        <span className="ml-2 text-xs text-warning">
                          {x.s.warnings.length} point(s)
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setOpen(open === e.id ? null : e.id)}
                      >
                        Détail
                      </Button>{" "}
                      {x && (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Bulletin de paie PDF ${e.name}`}
                          onClick={() =>
                            void pdf(x.s, x.status === "validated" ? "validated" : "draft", e.name)
                          }
                        >
                          <Download className="mr-1 h-4 w-4" />
                          Bulletin PDF
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {sel?.x && (
        <Panel
          title={`Bulletin de ${sel.e.name}`}
          subtitle={
            sel.x.status === "validated"
              ? `Validé${sel.e.payslip?.validatedAt ? ` le ${fdate(sel.e.payslip.validatedAt.slice(0, 10))}` : ""}`
              : "Contrôlez les lignes puis validez."
          }
          className="mb-6"
          actions={
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void pdf(
                    sel.x!.s,
                    sel.x!.status === "validated" ? "validated" : "draft",
                    sel.e.name,
                  )
                }
              >
                <Download className="mr-1 h-4 w-4" />
                Bulletin de paie (PDF)
              </Button>
              {sel.e.payslip && sel.x.status === "draft" && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(() => val({ data: { companyId: company.id, id: sel.e.payslip!.id } }))
                  }
                >
                  Valider ce bulletin
                </Button>
              )}
              {sel.e.payslip && sel.x.status === "draft" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Supprimer ce brouillon ?"))
                      void run(() =>
                        del({ data: { companyId: company.id, id: sel.e.payslip!.id } }),
                      );
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
              {sel.e.payslip && sel.x.status === "validated" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    const note =
                      window.prompt("Motif de la correction (demandée par le comptable ?)") ?? "";
                    if (note)
                      void run(() =>
                        reo({ data: { companyId: company.id, id: sel.e.payslip!.id, note } }),
                      );
                  }}
                >
                  Rouvrir pour correction
                </Button>
              )}
              {!sel.e.payslip && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      gen({ data: { companyId: company.id, period, employeeId: sel.e.id } }),
                    )
                  }
                >
                  Enregistrer en brouillon
                </Button>
              )}
            </div>
          }
        >
          <div className="space-y-4 p-4 text-sm">
            {sel.e.payslip?.correctionNote && (
              <p className="rounded border p-2 text-xs">
                Dernière correction : {sel.e.payslip.correctionNote}
              </p>
            )}
            {sel.x.s.warnings.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-warning">
                {sel.x.s.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            <table className="w-full">
              <tbody>
                {sel.x.s.earnings.map((l) => (
                  <tr key={l.label} className="border-b">
                    <td className="py-1">{l.label}</td>
                    <td className="text-right">{l.qty ? `${l.qty} ${l.unit}` : ""}</td>
                    <td className="text-right">{l.rate ? fr(l.rate) : ""}</td>
                    <td className="text-right">{fr(l.amount)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="py-1" colSpan={3}>
                    Salaire brut
                  </td>
                  <td className="text-right">{fr(sel.x.s.gross)}</td>
                </tr>
              </tbody>
            </table>
            {sel.x.s.informative.map((t) => (
              <p key={t} className="text-xs text-muted-foreground">
                {t}
              </p>
            ))}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-1">Cotisation</th>
                    <th className="text-right">Base</th>
                    <th className="text-right">Taux sal.</th>
                    <th className="text-right">Salarié</th>
                    <th className="text-right">Taux pat.</th>
                    <th className="text-right">Employeur</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.x.s.contributions.map((c, i) => (
                    <tr key={`${c.code}${i}`} className="border-b">
                      <td className="py-1">{c.label}</td>
                      <td className="text-right">{fr(c.base)}</td>
                      <td className="text-right">{c.rateSal || ""}</td>
                      <td className="text-right">{c.amountSal ? fr(c.amountSal) : ""}</td>
                      <td className="text-right">{c.rateEmp || ""}</td>
                      <td className="text-right">{c.amountEmp ? fr(c.amountEmp) : ""}</td>
                    </tr>
                  ))}
                  <tr className="font-semibold">
                    <td className="py-1" colSpan={3}>
                      Total
                    </td>
                    <td className="text-right">{fr(sel.x.s.totalSal)}</td>
                    <td />
                    <td className="text-right">{fr(sel.x.s.totalEmp)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <dl className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">Net avant impôt</dt>
                <dd className="font-semibold">{fr(sel.x.s.netBeforeTax)} €</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Indemnités non soumises</dt>
                <dd className="font-semibold">{fr(sel.x.s.exemptTotal)} €</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">PAS ({sel.x.s.pasRate} %)</dt>
                <dd className="font-semibold">{fr(sel.x.s.pas)} €</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Net à payer</dt>
                <dd className="font-semibold">{fr(sel.x.s.netToPay)} €</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Congés : acquis {sel.x.s.conges.acquired} j · pris {sel.x.s.conges.taken} j · solde{" "}
              {sel.x.s.conges.balance} j
            </p>
          </div>
        </Panel>
      )}
      <DsnGuide
        period={period}
        employer={d.employer}
        settings={settings}
        employees={d.employees.length}
        identities={q.data.employees.map((e) => e.identity)}
        slips={rows.flatMap((r) =>
          r.x
            ? [
                {
                  name: r.e.name,
                  employeeId: r.e.id,
                  status: r.x.status,
                  snapshot: r.x.s,
                  ssn: r.e.profile.ssn,
                },
              ]
            : [],
        )}
        absences={d.absences.map((a) => ({
          employeeId: a.employeeId,
          name: d.employees.find((e) => e.id === a.employeeId)?.name ?? "?",
          kind: a.kind,
          start: a.start,
          end: a.end,
          days: a.days,
        }))}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title="Absences (congés, maladie, accident du travail…)"
          subtitle="Elles modifient automatiquement le bulletin du mois concerné."
        >
          <form
            className="grid gap-3 p-4 sm:grid-cols-2"
            onSubmit={(ev: FormEvent) => {
              ev.preventDefault();
              void run(async () => {
                await saveAbs({
                  data: {
                    companyId: company.id,
                    employeeId: abs.employeeId,
                    kind: abs.kind,
                    start: abs.start,
                    end: abs.end,
                    days: num(abs.days),
                    maintienPct: num(abs.maintien),
                    note: abs.note,
                  },
                });
                setAbs({ ...abs, start: "", end: "", days: "", note: "" });
              });
            }}
          >
            <Field label="Salarié">
              <select
                required
                className={inp}
                value={abs.employeeId}
                onChange={(e) => setAbs({ ...abs, employeeId: e.target.value })}
              >
                <option value="">Choisir…</option>
                {d.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type">
              <select
                className={inp}
                value={abs.kind}
                onChange={(e) => setAbs({ ...abs, kind: e.target.value as AbsenceKind })}
              >
                {(Object.keys(ABSENCE_LABEL) as AbsenceKind[])
                  .filter((k) => k !== "intemperies" || settings.btp || abs.kind === k)
                  .map((k) => (
                    <option key={k} value={k}>
                      {ABSENCE_LABEL[k]}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Du">
              <input
                required
                type="date"
                className={inp}
                value={abs.start}
                onChange={(e) => setAbs({ ...abs, start: e.target.value })}
              />
            </Field>
            <Field label="Au">
              <input
                required
                type="date"
                className={inp}
                value={abs.end}
                onChange={(e) => setAbs({ ...abs, end: e.target.value })}
              />
            </Field>
            <Field label="Jours ouvrés d'absence">
              <input
                required
                inputMode="decimal"
                className={inp}
                value={abs.days}
                onChange={(e) => setAbs({ ...abs, days: e.target.value })}
              />
            </Field>
            <Field label="Maintien de salaire % (maladie/AT)">
              <input
                inputMode="decimal"
                className={inp}
                value={abs.maintien}
                onChange={(e) => setAbs({ ...abs, maintien: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" size="sm" disabled={busy}>
                Ajouter l'absence
              </Button>
            </div>
          </form>
          <ul className="divide-y border-t text-sm">
            {d.absences.length === 0 && (
              <li className="p-4 text-muted-foreground">Aucune absence cette année.</li>
            )}
            {d.absences.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 p-3">
                <span>
                  {d.employees.find((e) => e.id === a.employeeId)?.name ?? "?"} ·{" "}
                  {ABSENCE_LABEL[a.kind]} · {fdate(a.start)} → {fdate(a.end)} · {a.days} j
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="Supprimer l'absence"
                  onClick={() =>
                    void run(() => delAbs({ data: { companyId: company.id, id: a.id } }))
                  }
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          title="Fiche de paie du salarié"
          subtitle="Catégorie, emploi, taux de prélèvement à la source, n° de sécurité sociale."
        >
          <div className="space-y-3 p-4">
            <Field label="Salarié">
              <select
                className={inp}
                value={prof?.id ?? ""}
                onChange={(e) => {
                  const x = d.employees.find((y) => y.id === e.target.value);
                  setProf(
                    x
                      ? {
                          id: x.id,
                          category: x.profile.category,
                          emploi: x.profile.emploi,
                          coefficient: x.profile.coefficient,
                          hireDate: x.profile.hireDate,
                          pasRate: String(x.profile.pasRate),
                          ssn: x.profile.ssn,
                          weeklyHours: String(x.profile.weeklyHours ?? 35),
                          primeAssiduite: String(x.profile.primeAssiduite ?? 0),
                          contract: x.profile.contract ?? "cdi",
                          adjustments: x.profile.adjustments ?? [],
                        }
                      : null,
                  );
                }}
              >
                <option value="">Choisir…</option>
                {d.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </Field>
            {prof && (
              <form
                className="grid gap-3 sm:grid-cols-2"
                onSubmit={(ev: FormEvent) => {
                  ev.preventDefault();
                  void run(() =>
                    saveProf({
                      data: {
                        companyId: company.id,
                        employeeId: prof.id,
                        category: prof.category,
                        emploi: prof.emploi,
                        coefficient: prof.coefficient,
                        hireDate: prof.hireDate,
                        pasRate: num(prof.pasRate),
                        ssn: prof.ssn,
                        weeklyHours: num(prof.weeklyHours) || 35,
                        primeAssiduite: num(prof.primeAssiduite),
                        contract: prof.contract,
                        adjustments: prof.adjustments,
                      },
                    }),
                  );
                }}
              >
                <Field label="Catégorie">
                  <select
                    className={inp}
                    value={prof.category}
                    onChange={(e) => setProf({ ...prof, category: e.target.value as Category })}
                  >
                    {(Object.keys(CATEGORY_LABEL) as Category[]).map((k) => (
                      <option key={k} value={k}>
                        {CATEGORY_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Emploi">
                  <input
                    className={inp}
                    value={prof.emploi}
                    onChange={(e) => setProf({ ...prof, emploi: e.target.value })}
                  />
                </Field>
                <Field label="Coefficient / niveau">
                  <input
                    className={inp}
                    value={prof.coefficient}
                    onChange={(e) => setProf({ ...prof, coefficient: e.target.value })}
                  />
                </Field>
                <Field label="Date d'entrée">
                  <input
                    type="date"
                    className={inp}
                    value={prof.hireDate}
                    onChange={(e) => setProf({ ...prof, hireDate: e.target.value })}
                  />
                </Field>
                <Field label="Taux PAS % (impots.gouv)">
                  <input
                    inputMode="decimal"
                    className={inp}
                    value={prof.pasRate}
                    onChange={(e) => setProf({ ...prof, pasRate: e.target.value })}
                  />
                </Field>
                <Field label="N° de sécurité sociale">
                  <input
                    className={inp}
                    value={prof.ssn}
                    onChange={(e) => setProf({ ...prof, ssn: e.target.value })}
                  />
                </Field>
                <Field label="Durée hebdomadaire du contrat (35 h = 151,67 h par mois)">
                  <input
                    inputMode="decimal"
                    className={inp}
                    value={prof.weeklyHours}
                    onChange={(e) => setProf({ ...prof, weeklyHours: e.target.value })}
                  />
                </Field>
                <Field label="Prime d'assiduité mensuelle (€ brut, 0 = aucune)">
                  <input
                    inputMode="decimal"
                    className={inp}
                    value={prof.primeAssiduite}
                    onChange={(e) => setProf({ ...prof, primeAssiduite: e.target.value })}
                  />
                </Field>
                <Field label="Type de contrat">
                  <select
                    className={inp}
                    value={prof.contract}
                    onChange={(e) =>
                      setProf({ ...prof, contract: e.target.value as typeof prof.contract })
                    }
                  >
                    <option value="cdi">CDI</option>
                    <option value="cdd">CDD</option>
                    <option value="apprenti">Apprentissage</option>
                    <option value="professionnalisation">Contrat de professionnalisation</option>
                  </select>
                </Field>
                <div className="space-y-2 rounded-lg border p-3 sm:col-span-2">
                  <p className="text-sm font-medium">
                    Éléments particuliers (fin de contrat, primes exceptionnelles, retenues)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Fin de CDD : indemnité de fin de contrat (10 % du brut total, sauf exclusion) et
                    indemnité compensatrice de congés payés (la plus favorable entre le maintien de
                    salaire et le dixième du brut ; non due par vous pour les ouvriers affiliés à la
                    caisse du bâtiment, qui la verse) : élément « soumis à cotisations ». Retenue =
                    saisie sur salaire ou avance : vous calculez la fraction saisissable.
                  </p>
                  {prof.adjustments.length > 0 && (
                    <ul className="space-y-1 text-sm">
                      {prof.adjustments.map((x, i) => (
                        <li
                          key={`${x.period}-${x.label}-${i}`}
                          className="flex flex-wrap items-center justify-between gap-2 border-b py-1"
                        >
                          <span>
                            {x.period.slice(5)}/{x.period.slice(0, 4)} · {x.label} ·{" "}
                            {ADJUSTMENT_KIND_LABEL[x.kind]}
                          </span>
                          <span className="flex items-center gap-2">
                            <strong>{fr(x.amount)} €</strong>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setProf({
                                  ...prof,
                                  adjustments: prof.adjustments.filter((_, k) => k !== i),
                                })
                              }
                            >
                              Retirer
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="grid gap-2 sm:grid-cols-4">
                    <input
                      className={inp}
                      type="month"
                      aria-label="Mois du bulletin"
                      value={adj.period || period}
                      onChange={(e) => setAdj({ ...adj, period: e.target.value })}
                    />
                    <input
                      className={inp}
                      placeholder="Libellé (ex. Indemnité de fin de CDD)"
                      value={adj.label}
                      onChange={(e) => setAdj({ ...adj, label: e.target.value })}
                    />
                    <input
                      className={inp}
                      inputMode="decimal"
                      placeholder="Montant €"
                      value={adj.amount}
                      onChange={(e) => setAdj({ ...adj, amount: e.target.value })}
                    />
                    <select
                      className={inp}
                      value={adj.kind}
                      onChange={(e) => setAdj({ ...adj, kind: e.target.value as AdjustmentKind })}
                    >
                      {(Object.keys(ADJUSTMENT_KIND_LABEL) as AdjustmentKind[]).map((k) => (
                        <option key={k} value={k}>
                          {ADJUSTMENT_KIND_LABEL[k]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!adj.label.trim() || !(num(adj.amount) > 0)}
                    onClick={() => {
                      setProf({
                        ...prof,
                        adjustments: [
                          ...prof.adjustments,
                          {
                            period: adj.period || period,
                            label: adj.label.trim(),
                            amount: num(adj.amount),
                            kind: adj.kind,
                          },
                        ],
                      });
                      setAdj({ period: "", label: "", amount: "", kind: "soumis" });
                    }}
                  >
                    Ajouter à la liste (puis Enregistrer)
                  </Button>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    Enregistrer
                  </Button>
                </div>
              </form>
            )}
          </div>
        </Panel>
      </div>
      <Panel
        title="Paramètres de paie de l'entreprise"
        subtitle="Seules ces informations changent d'une entreprise à l'autre. Tout le reste est calculé automatiquement."
      >
        <div className="space-y-2 border-b p-4 text-sm">
          <p>
            <strong>Identiques pour toutes les sociétés (rien à saisir) :</strong> cotisations
            légales (maladie, vieillesse, allocations familiales, chômage, retraite complémentaire,
            CSG/CRDS), plafond de la Sécurité sociale, SMIC, réduction générale (RGDU), heures
            supplémentaires, congés acquis. Ces taux dépendent de la date du bulletin et sont mis à
            jour par LENK OS chaque année.
          </p>
          <p>
            <strong>Propres à votre entreprise (à renseigner ci-dessous) :</strong> votre taux
            d'accident du travail, votre caisse de congés payés, votre activité (gros ou second
            œuvre), votre contrat de prévoyance et de mutuelle, vos identifiants.
          </p>
        </div>
        <form
          className="grid gap-4 p-4 sm:grid-cols-2"
          onSubmit={(ev: FormEvent) => {
            ev.preventDefault();
            void run(() => saveSet({ data: { companyId: company.id, settings } }));
          }}
        >
          <fieldset className="space-y-3 sm:col-span-2">
            <legend className="mb-1 text-sm font-semibold">1. Identité sur le bulletin</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Code APE (NAF)">
                <input
                  className={inp}
                  placeholder="ex. 4120A"
                  value={settings.ape}
                  onChange={(e) => setSet({ ...settings, ape: e.target.value })}
                />
                <Hint>
                  Sur l'avis de situation Sirene (INSEE) ou le Kbis. Bâtiment : 4120A/B
                  (construction), 4399C (maçonnerie), 4322B (chauffage)…
                </Hint>
              </Field>
              <Field label="N° employeur URSSAF">
                <input
                  className={inp}
                  value={settings.urssaf}
                  onChange={(e) => setSet({ ...settings, urssaf: e.target.value })}
                />
                <Hint>
                  Sur votre espace urssaf.fr, rubrique « Mon compte » ou sur vos échéanciers.
                </Hint>
              </Field>
              <Field label="Convention collective">
                <input
                  className={inp}
                  value={settings.convention}
                  onChange={(e) => setSet({ ...settings, convention: e.target.value })}
                />
                <Hint>
                  Mentionnée sur le contrat de travail. Bâtiment ouvriers : moins de 10 salariés
                  IDCC 1596, plus de 10 IDCC 1597. ETAM : 2609.
                </Hint>
              </Field>
            </div>
          </fieldset>
          <fieldset className="space-y-3 sm:col-span-2">
            <legend className="mb-1 text-sm font-semibold">
              2. Cotisations propres à votre entreprise
            </legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Taux d'accident du travail (AT/MP) %">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.atRate)}
                  onChange={(e) => setSet({ ...settings, atRate: num(e.target.value) })}
                />
                <Hint>
                  Notifié chaque année par la CARSAT (courrier ou compte AT/MP sur net-entreprises).
                  Il dépend de votre métier et de vos sinistres : pas de valeur standard.
                </Hint>
              </Field>
              {settings.btp && (
                <Field label="Activité du bâtiment (intempéries)">
                  <select
                    className={inp}
                    value={String(settings.intemperiesRate)}
                    onChange={(e) => setSet({ ...settings, intemperiesRate: num(e.target.value) })}
                  >
                    <option value="0.68">Gros œuvre (0,68 %)</option>
                    <option value="0.13">Second œuvre (0,13 %)</option>
                    <option value="0">Hors bâtiment (0 %)</option>
                  </select>
                  <Hint>
                    Gros œuvre : maçonnerie, terrassement, charpente, couverture… Second œuvre :
                    plomberie, électricité, peinture, menuiserie, plâtrerie…
                  </Hint>
                </Field>
              )}
              {settings.btp && (
                <Field label="Taux de votre caisse de congés payés %">
                  <input
                    inputMode="decimal"
                    className={inp}
                    value={String(settings.caisseCongesRate)}
                    onChange={(e) => setSet({ ...settings, caisseCongesRate: num(e.target.value) })}
                  />
                  <Hint>
                    Fixé par votre caisse (CIBTP, selon la région) : voir votre appel de
                    cotisations. Seuls les ouvriers sont concernés.
                  </Hint>
                </Field>
              )}
              <Field label="Versement mobilité %">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.versementMobilite)}
                  onChange={(e) => setSet({ ...settings, versementMobilite: num(e.target.value) })}
                />
                <Hint>
                  Dû seulement si 11 salariés ou plus dans une zone de transport en commun. Moins de
                  11 salariés : 0.
                </Hint>
              </Field>
              <Field label="Formation professionnelle %">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.formationRate)}
                  onChange={(e) => setSet({ ...settings, formationRate: num(e.target.value) })}
                />
                <Hint>0,55 % si moins de 11 salariés, 1 % à partir de 11.</Hint>
              </Field>
            </div>
          </fieldset>
          <fieldset className="space-y-3 sm:col-span-2">
            <legend className="mb-1 text-sm font-semibold">3. Prévoyance et mutuelle</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {settings.btp && (
                <label className="flex items-start gap-2 text-sm sm:col-span-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={settings.prevoyanceAuto}
                    onChange={(e) => setSet({ ...settings, prevoyanceAuto: e.target.checked })}
                  />
                  <span>
                    Prévoyance obligatoire du bâtiment (PRO BTP) aux taux conventionnels : ouvriers
                    0,87 % salarié + 1,72 % employeur, ETAM 0,60 % + 1,25 %.{" "}
                    <span className="text-xs text-muted-foreground">
                      Décochez si vous avez un autre organisme et saisissez ses taux.
                    </span>
                  </span>
                </label>
              )}
              <Field label="Autre prévoyance, salarié %">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.prevoyanceSal)}
                  onChange={(e) => setSet({ ...settings, prevoyanceSal: num(e.target.value) })}
                />
              </Field>
              <Field label="Autre prévoyance, employeur %">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.prevoyanceEmp)}
                  onChange={(e) => setSet({ ...settings, prevoyanceEmp: num(e.target.value) })}
                />
              </Field>
              <div />
              <Field label="Mutuelle, part salarié €/mois">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.mutuelleSal)}
                  onChange={(e) => setSet({ ...settings, mutuelleSal: num(e.target.value) })}
                />
                <Hint>
                  Montant de votre contrat. La complémentaire santé collective est obligatoire dès
                  le 1er salarié, avec au moins 50 % payés par l'employeur.
                </Hint>
              </Field>
              <Field label="Mutuelle, part employeur €/mois">
                <input
                  inputMode="decimal"
                  className={inp}
                  value={String(settings.mutuelleEmp)}
                  onChange={(e) => setSet({ ...settings, mutuelleEmp: num(e.target.value) })}
                />
              </Field>
            </div>
          </fieldset>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="mb-1 text-sm font-semibold">4. Situation de l'entreprise</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.mensualisation}
                onChange={(e) => setSet({ ...settings, mensualisation: e.target.checked })}
              />
              Salaire mensualisé (151,67 h par mois pour un temps plein) : recommandé pour les CDI,
              les heures supplémentaires restent payées en plus
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.heuresCompl33}
                onChange={(e) => setSet({ ...settings, heuresCompl33: e.target.checked })}
              />
              Temps partiel : un accord de branche autorise les heures complémentaires jusqu'au
              tiers de la durée du contrat (sinon 10 %)
            </label>
            {settings.btp && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.btp}
                  onChange={(e) => setSet({ ...settings, btp: e.target.checked })}
                />
                Entreprise du bâtiment (intempéries, OPPBTP, CCCA)
              </label>
            )}
            {settings.btp && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.caisseConges}
                  onChange={(e) => setSet({ ...settings, caisseConges: e.target.checked })}
                />
                Mes ouvriers sont affiliés à une caisse de congés payés du bâtiment
              </label>
            )}
            <Field label="Jour de paie du mois (0 = dernier jour du mois)">
              <input
                inputMode="numeric"
                className={inp}
                value={String(settings.payDay)}
                onChange={(e) =>
                  setSet({
                    ...settings,
                    payDay: Math.min(
                      31,
                      Math.max(0, Math.round(Number(e.target.value.replace(",", ".")) || 0)),
                    ),
                  })
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.effectif50}
                onChange={(e) => setSet({ ...settings, effectif50: e.target.checked })}
              />
              50 salariés ou plus (change le calcul de la réduction générale)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.heuresSupDeduction}
                onChange={(e) => setSet({ ...settings, heuresSupDeduction: e.target.checked })}
              />
              Moins de 20 salariés : déduction forfaitaire de 1,50 € par heure supplémentaire
            </label>
          </fieldset>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>
              Enregistrer les paramètres
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              En cas de doute sur un champ, laissez-le tel quel et demandez à votre comptable : les
              bulletins signalent ce qui manque avant validation.
            </p>
          </div>
        </form>
      </Panel>
    </div>
  );
}
