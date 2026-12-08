import { downloadContract } from "@/lib/immo-contracts-pdf";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import {
  listSafetyItems,
  removeSafetyItem,
  saveEmployeeFile,
  saveSafetyItem,
} from "@/lib/employee.functions";
import { CONTRACT_TYPES, employeeAlerts, maskSsn } from "@/lib/employee";
import {
  MEDICAL_OPINIONS,
  safetyRows,
  type SafetyItem,
  type SafetyRow,
} from "@/lib/employee-safety";
import type { BusinessRow, Company } from "@/types/btp";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, Kpi, KpiGrid, Panel, Status } from "./ui";
import { SafetyTable } from "./SafetyTable";
import { EmployeeDocuments } from "./EmployeeDocuments";
import { labourTotals } from "@/lib/operations";
import { eur } from "@/lib/fmt";
import { fdate } from "@/lib/fmt";

const str = (r: BusinessRow | null | undefined, k: string) =>
  r && r[k] !== null && r[k] !== undefined ? String(r[k]) : "";
const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
function nameParts(r: BusinessRow | null) {
  if (!r) return { first: "", last: "" };
  const first = str(r, "first_name"),
    last = str(r, "last_name");
  if (first || last) return { first, last };
  const [head = "", ...rest] = String(r.name).trim().split(/\s+/);
  return { first: head, last: rest.join(" ") };
}
function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** Fiche complète d'un salarié : s'ouvre comme une page, se ferme avec la croix. Réservé au dirigeant. */
export function EmployeeSheet({
  company,
  employee,
  onClose,
  defaultWorker = "salarie",
}: {
  company: Company;
  employee: BusinessRow | null;
  onClose: () => void;
  defaultWorker?: "salarie" | "independant";
}) {
  const [current, setCurrent] = useState<BusinessRow | null>(employee);
  const [tab, setTab] = useState("fiche");
  const today = todayParis();
  const list = useServerFn(listBusiness),
    save = useServerFn(saveEmployeeFile),
    listSafety = useServerFn(listSafetyItems),
    saveItem = useServerFn(saveSafetyItem),
    removeItem = useServerFn(removeSafetyItem),
    qc = useQueryClient();
  const [contractType, setContractType] = useState(str(employee, "contract_type")),
    [status, setStatus] = useState(str(employee, "employment_status") || "actif"),
    [showSsn, setShowSsn] = useState(false),
    [worker, setWorker] = useState(str(employee, "worker_status") || defaultWorker),
    [ownVeh, setOwnVeh] = useState(str(employee, "own_vehicle") === "true");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [itemOpen, setItemOpen] = useState(false),
    [itemEdit, setItemEdit] = useState<SafetyItem | null>(null),
    [itemError, setItemError] = useState(""),
    [confirmId, setConfirmId] = useState("");
  const [hasHab, setHasHab] = useState(true),
    [hasEpi, setHasEpi] = useState(false),
    [signed, setSigned] = useState(false);

  const safety = useQuery({
    queryKey: ["safety-items", company.id],
    queryFn: () => listSafety({ data: { companyId: company.id } }),
    enabled: !!current,
  });
  const timesheets = useQuery({
    queryKey: ["business", company.id, "timesheets"],
    queryFn: () => list({ data: { companyId: company.id, table: "timesheets" } }),
    enabled: !!current,
  });
  const projects = useQuery({
    queryKey: ["business", company.id, "projects"],
    queryFn: () => list({ data: { companyId: company.id, table: "projects" } }),
    enabled: !!current,
  });
  useEffect(() => {
    setConfirmId("");
  }, [tab]);

  const me = current
    ? safetyRows(
        [
          {
            id: current.id,
            name: current.name,
            trade: current["trade"],
            job_title: current["job_title"],
            medical_opinion: current["medical_opinion"],
          },
        ],
        (safety.data ?? []).filter((i) => i.employee_id === current.id),
        today,
      )
    : [];
  const alerts = current ? employeeAlerts(current as never, today) : [];
  const mySheets = (timesheets.data ?? []).filter(
    (t) => current && t["employee_id"] === current.id,
  );
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const recent = mySheets.filter((t) => String(t["entry_date"] ?? "") >= since);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const f = new FormData(e.currentTarget),
      t = (k: string) => String(f.get(k) ?? ""),
      d = (k: string) => t(k) || null,
      n = (k: string) => (t(k) === "" ? null : Number(t(k)));
    try {
      const saved = await save({
        data: {
          companyId: company.id,
          ...(current ? { id: current.id } : {}),
          firstName: t("firstName"),
          lastName: t("lastName"),
          birthDate: d("birthDate"),
          birthPlace: t("birthPlace"),
          nationality: t("nationality"),
          socialSecurityNumber: t("ssn"),
          address: t("address"),
          postalCode: t("postalCode"),
          city: t("city"),
          phone: t("phone"),
          email: t("email"),
          jobTitle: t("jobTitle"),
          trade: t("trade"),
          qualification: t("qualification"),
          contractType: (t("contractType") || null) as never,
          hireDate: d("hireDate"),
          contractEndDate: d("contractEndDate"),
          trialEndDate: d("trialEndDate"),
          weeklyHours: n("weeklyHours"),
          nextMedicalVisit: d("nextMedicalVisit"),
          medicalOpinion: t("medicalOpinion") as never,
          medicalOpinionDate: d("medicalOpinionDate"),
          certifications: t("certifications"),
          emergencyContactName: t("emergencyName"),
          emergencyContactPhone: t("emergencyPhone"),
          payMode: t("payMode") as "hourly" | "daily",
          payRate:
            worker === "salarie" && Number(t("monthlyBase") || 0) > 0
              ? Math.round(
                  (Number(t("monthlyBase")) / (((n("weeklyHours") || 35) * 52) / 12)) * 10000,
                ) / 10000
              : Number(t("payRate") || 0),
          employerRate: Number(t("employerRate") || 0),
          employmentStatus: t("employmentStatus") as "actif" | "parti",
          workerStatus: worker as "salarie" | "independant",
          ownVehicle: ownVeh,
          vehicleCv: ownVeh ? Number(t("vehicleCv") || 0) || null : null,
          vehicleElectric: ownVeh && f.get("vehicleElectric") === "on",
          microSiret: t("microSiret"),
          departureDate: d("departureDate"),
          departureReason: t("departureReason"),
          notes: t("notes"),
        },
      });
      await qc.invalidateQueries({ queryKey: ["business", company.id, "employees"] });
      setCurrent(saved as BusinessRow);
      setNotice(
        current
          ? "Fiche enregistrée."
          : "Salarié créé : vous pouvez maintenant compléter sa sécurité.",
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Enregistrement impossible";
      try {
        const parsed = JSON.parse(msg) as Array<{ message?: string }>;
        setError(
          parsed
            .map((p) => p.message)
            .filter(Boolean)
            .join(" · ") || msg,
        );
      } catch {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  function openItem(item: SafetyItem | null) {
    setItemEdit(item);
    setItemError("");
    setHasHab(item ? Boolean(item.habilitation_title) : true);
    setHasEpi(item ? Boolean(item.epi_name) : false);
    setSigned(Boolean(item?.signed_on));
    setItemOpen(true);
  }
  async function persistItem(item: SafetyItem | null, override: Record<string, unknown>) {
    if (!current) return;
    await saveItem({
      data: {
        companyId: company.id,
        employeeId: current.id,
        ...(item ? { id: item.id } : {}),
        habilitationTitle: item?.habilitation_title ?? "",
        habilitationExpiresOn: item?.habilitation_expires_on ?? null,
        epiName: item?.epi_name ?? "",
        ceStandard: item?.ce_standard ?? "",
        epiAssignedOn: item?.epi_assigned_on ?? null,
        epiLastCheckOn: item?.epi_last_check_on ?? null,
        epiNextCheckOn: item?.epi_next_check_on ?? null,
        signedOn: item?.signed_on ?? null,
        notes: item?.notes ?? "",
        ...override,
      } as never,
    });
    await qc.invalidateQueries({ queryKey: ["safety-items", company.id] });
  }
  async function submitItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setItemError("");
    const f = new FormData(e.currentTarget),
      t = (k: string) => String(f.get(k) ?? ""),
      d = (k: string) => t(k) || null;
    try {
      await persistItem(itemEdit, {
        habilitationTitle: hasHab ? t("habTitle") : "",
        habilitationExpiresOn: hasHab ? d("habExpires") : null,
        epiName: hasEpi ? t("epiName") : "",
        ceStandard: hasEpi ? t("ce") : "",
        epiAssignedOn: hasEpi ? d("epiAssigned") : null,
        epiLastCheckOn: hasEpi ? d("epiLast") : null,
        epiNextCheckOn: hasEpi ? d("epiNext") : null,
        signedOn: signed ? (d("signedOn") ?? today) : null,
        notes: t("itemNotes"),
      });
      setItemOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Enregistrement impossible";
      try {
        const parsed = JSON.parse(msg) as Array<{ message?: string }>;
        setItemError(
          parsed
            .map((p) => p.message)
            .filter(Boolean)
            .join(" · ") || msg,
        );
      } catch {
        setItemError(msg);
      }
    } finally {
      setBusy(false);
    }
  }
  async function toggleSign(r: SafetyRow) {
    if (!r.item) return;
    try {
      await persistItem(r.item, { signedOn: r.signed ? null : today });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mise à jour impossible");
    }
  }
  async function remove(r: SafetyRow) {
    if (!r.item) return;
    if (confirmId !== r.item.id) {
      setConfirmId(r.item.id);
      return;
    }
    try {
      await removeItem({ data: { companyId: company.id, id: r.item.id } });
      setConfirmId("");
      await qc.invalidateQueries({ queryKey: ["safety-items", company.id] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Suppression impossible");
    }
  }

  const x = current ?? undefined;
  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="h-[94dvh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{current ? current.name : "Nouveau salarié"}</DialogTitle>
          <DialogDescription>
            {current
              ? [
                  str(x, "job_title"),
                  str(x, "contract_type"),
                  str(x, "employment_status") === "parti" ? "Parti" : "En poste",
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Renseignez l’identité, puis enregistrez pour accéder au suivi sécurité et à l’activité."}
          </DialogDescription>
        </DialogHeader>
        {alerts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {alerts.map((a, i) => (
              <Status key={i} tone={a.overdue ? "danger" : "warning"}>
                {a.label} · {fdate(a.date)}
              </Status>
            ))}
          </div>
        )}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4">
            <TabsTrigger value="fiche">Fiche</TabsTrigger>
            <TabsTrigger value="securite" disabled={!current}>
              Sécurité
            </TabsTrigger>
            <TabsTrigger value="documents" disabled={!current}>
              Documents
            </TabsTrigger>
            <TabsTrigger value="paie" disabled={!current}>
              Paie
            </TabsTrigger>
            <TabsTrigger value="activite" disabled={!current}>
              Activité
            </TabsTrigger>
          </TabsList>

          <TabsContent value="fiche">
            <form key={current?.id ?? "new"} className="space-y-4" onSubmit={submit}>
              <Section title="Identité">
                <Field label="Prénom *">
                  <Input name="firstName" required defaultValue={nameParts(current).first} />
                </Field>
                <Field label="Nom *">
                  <Input name="lastName" required defaultValue={nameParts(current).last} />
                </Field>
                <Field label="Date de naissance">
                  <Input name="birthDate" type="date" defaultValue={str(x, "birth_date")} />
                </Field>
                <Field label="Lieu de naissance">
                  <Input name="birthPlace" defaultValue={str(x, "birth_place")} />
                </Field>
                <Field label="Nationalité">
                  <Input name="nationality" defaultValue={str(x, "nationality")} />
                </Field>
                <Field label="N° de sécurité sociale (15 chiffres)">
                  <div className="flex gap-2">
                    <Input
                      name="ssn"
                      inputMode="numeric"
                      autoComplete="off"
                      type={showSsn || !current ? "text" : "password"}
                      defaultValue={str(x, "social_security_number")}
                      placeholder="1 85 05 78 006 084 36"
                    />
                    {current && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowSsn((v) => !v)}
                      >
                        {showSsn ? "Masquer" : "Afficher"}
                      </Button>
                    )}
                  </div>
                  {current && !showSsn && str(x, "social_security_number") && (
                    <span className="text-xs text-muted-foreground">
                      {maskSsn(str(x, "social_security_number"))}
                    </span>
                  )}
                </Field>
              </Section>
              <Section title="Coordonnées">
                <Field label="Adresse" wide>
                  <Input name="address" defaultValue={str(x, "address")} />
                </Field>
                <Field label="Code postal">
                  <Input name="postalCode" defaultValue={str(x, "postal_code")} />
                </Field>
                <Field label="Ville">
                  <Input name="city" defaultValue={str(x, "city")} />
                </Field>
                <Field label="Téléphone">
                  <Input name="phone" type="tel" defaultValue={str(x, "phone")} />
                </Field>
                <Field label="E-mail">
                  <Input name="email" type="email" defaultValue={str(x, "email")} />
                </Field>
                <Field label="Personne à prévenir en cas d’urgence">
                  <Input name="emergencyName" defaultValue={str(x, "emergency_contact_name")} />
                </Field>
                <Field label="Téléphone de cette personne">
                  <Input
                    name="emergencyPhone"
                    type="tel"
                    defaultValue={str(x, "emergency_contact_phone")}
                  />
                </Field>
              </Section>
              <div
                role="note"
                className="rounded-md border border-primary/30 bg-accent/40 p-3 text-xs leading-relaxed text-muted-foreground"
              >
                <p className="mb-1 text-sm font-medium text-foreground">
                  Formalités d’embauche (rappel)
                </p>
                <p>
                  <strong>DPAE :</strong> à faire auprès de l’Urssaf (ou de la MSA) avant la prise
                  de fonction, au plus tôt 8 jours avant l’embauche, en ligne ; elle est obligatoire
                  au-delà de 50 DPAE l’année précédente. Conservez l’accusé de réception et remettez
                  une copie au salarié. Son oubli expose à des sanctions pour travail dissimulé.
                </p>
                <p className="mt-1">
                  <strong>Registre unique du personnel :</strong> obligatoire dès le premier
                  salarié, à renseigner à l’embauche : nom, prénom, nationalité, date de naissance,
                  sexe, emploi, qualification, date d’entrée, mention du type de contrat, titre de
                  travail pour un étranger, date de sortie. Le logiciel ne tient pas ce registre à
                  votre place : ces informations sont celles de cette fiche.
                </p>
                <p className="mt-1">
                  Rappel général, à vérifier avec votre expert-comptable ou l’Urssaf (
                  <a
                    className="text-primary underline"
                    href="https://bpifrance-creation.fr/encyclopedie/gerer-lentreprise/gestion-ressources-humaines/formalites-dembauche-salaries"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    source : Bpifrance Création
                  </a>
                  ).
                </p>
              </div>
              <Section title="Statut dans l’établissement">
                <Field label="Statut *">
                  <select
                    name="workerStatus"
                    className="native-select w-full"
                    value={worker}
                    onChange={(e) => setWorker(e.target.value)}
                  >
                    <option value="salarie">Salarié (bulletin de paie)</option>
                    <option value="independant">
                      Indépendant / microentreprise (agent commercial)
                    </option>
                  </select>
                </Field>
                {worker === "independant" && (
                  <Field label="SIRET de sa microentreprise">
                    <Input name="microSiret" defaultValue={str(x, "micro_siret")} />
                  </Field>
                )}
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {worker === "salarie"
                    ? "Salarié : base fixe + prime sur les ventes et locations (pourcentage signé au contrat, réglé sur la fiche du salarié). Il apparaît dans Paie."
                    : "Indépendant : pas de bulletin de paie. Il est rémunéré en rétrocession d’honoraires sur facture ; le relevé du mois se prépare dans Paie. Pas de contrat de travail : un contrat d’agent commercial."}
                </p>
                <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void downloadContract(worker as "salarie" | "independant", {
                        agency: {
                          name: company.name,
                          address: String(
                            (company as unknown as Record<string, unknown>)["address"] ?? "",
                          ),
                          siret: String(
                            (company as unknown as Record<string, unknown>)["siret"] ?? "",
                          ),
                        },
                        person: {
                          name: str(current ?? undefined, "name"),
                          address: [
                            str(current ?? undefined, "address"),
                            str(current ?? undefined, "postal_code"),
                            str(current ?? undefined, "city"),
                          ]
                            .filter(Boolean)
                            .join(" "),
                          siret: str(current ?? undefined, "micro_siret"),
                          ssn: str(current ?? undefined, "social_security_number"),
                          birth: str(current ?? undefined, "birth_date"),
                        },
                      })
                    }
                  >
                    Contrat {worker === "salarie" ? "de travail" : "d’agent commercial"} pré-rempli
                    (PDF)
                  </Button>
                </div>
              </Section>
              <Section title="Contrat">
                <Field label="Poste">
                  <Input
                    name="jobTitle"
                    placeholder="Vendeur VO, préparateur esthétique, mécanicien, convoyeur, assistant administratif…"
                    defaultValue={str(x, "job_title")}
                  />
                </Field>
                <Field label="Spécialité">
                  <Input
                    name="trade"
                    placeholder="Vente, location, gestion locative, syndic…"
                    defaultValue={str(x, "trade")}
                  />
                </Field>
                <Field label="Qualification / coefficient">
                  <Input
                    name="qualification"
                    placeholder="Niveau I échelon 1, niveau II…"
                    defaultValue={str(x, "qualification")}
                  />
                </Field>
                <Field label="Type de contrat">
                  <select
                    name="contractType"
                    className="native-select w-full"
                    value={contractType}
                    onChange={(e) => setContractType(e.target.value)}
                  >
                    <option value="">Non renseigné</option>
                    {CONTRACT_TYPES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Date d’embauche">
                  <Input name="hireDate" type="date" defaultValue={str(x, "hire_date")} />
                </Field>
                {contractType === "CDD" && (
                  <Field label="Fin du CDD *">
                    <Input
                      name="contractEndDate"
                      type="date"
                      required
                      defaultValue={str(x, "contract_end_date")}
                    />
                  </Field>
                )}
                <Field label="Fin de période d’essai">
                  <Input name="trialEndDate" type="date" defaultValue={str(x, "trial_end_date")} />
                </Field>
                <Field label="Heures par semaine">
                  <Input
                    name="weeklyHours"
                    type="number"
                    min="0"
                    max="60"
                    step="0.5"
                    defaultValue={str(x, "weekly_hours")}
                  />
                </Field>
              </Section>
              <Section title="Véhicule personnel (frais kilométriques)">
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={ownVeh}
                    onChange={(e) => setOwnVeh(e.target.checked)}
                  />
                  Utilise son véhicule personnel pour son travail : ses kilomètres lui sont
                  remboursés (barème fiscal, voir « Trajets des salariés »).
                </label>
                {ownVeh && (
                  <>
                    <Field label="Puissance fiscale (CV)">
                      <Input
                        name="vehicleCv"
                        type="number"
                        min="1"
                        max="20"
                        required
                        defaultValue={str(x, "vehicle_cv")}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="vehicleElectric"
                        defaultChecked={str(x, "vehicle_electric") === "true"}
                      />
                      Véhicule électrique (+20 %)
                    </label>
                  </>
                )}
              </Section>
              {worker === "salarie" && (
                <Section title="Rémunération (pour la préparation de paie)">
                  <Field label="Salaire mensuel brut fixe (€)">
                    <Input
                      name="monthlyBase"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Ex. 1800 : remplace le taux horaire ci-dessous"
                    />
                  </Field>
                  <Field label="Mode de paie">
                    <select
                      name="payMode"
                      className="native-select w-full"
                      defaultValue={str(x, "pay_mode") || "hourly"}
                    >
                      <option value="hourly">À l’heure</option>
                      <option value="daily">À la journée</option>
                    </select>
                  </Field>
                  <Field label="Salaire brut par heure ou jour (€)">
                    <Input
                      name="payRate"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={str(x, "pay_rate") || "0"}
                    />
                  </Field>
                  <Field label="Coût employeur par heure ou jour (€)">
                    <Input
                      name="employerRate"
                      type="number"
                      min="0"
                      step="0.01"
                      defaultValue={str(x, "employer_rate") || "0"}
                    />
                  </Field>
                </Section>
              )}
              <Section title="Santé et sécurité">
                <Field label="Avis médical d’aptitude">
                  <select
                    name="medicalOpinion"
                    className="native-select w-full"
                    defaultValue={str(x, "medical_opinion")}
                  >
                    {MEDICAL_OPINIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Date de l’avis">
                  <Input
                    name="medicalOpinionDate"
                    type="date"
                    defaultValue={str(x, "medical_opinion_date")}
                  />
                </Field>
                <Field label="Prochaine visite médicale">
                  <Input
                    name="nextMedicalVisit"
                    type="date"
                    defaultValue={str(x, "next_medical_visit")}
                  />
                </Field>
                <Field
                  label="Carte professionnelle, attestation d’habilitation, formations (résumé libre)"
                  wide
                >
                  <Input
                    name="certifications"
                    placeholder="Attestation d’habilitation n° …, formation continue loi Alur (42 h / 3 ans), diplôme…"
                    defaultValue={str(x, "certifications")}
                  />
                </Field>
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  Ne saisissez ici que la conclusion d’aptitude, jamais de diagnostic ni de motif
                  médical. Le détail (habilitations, EPI, VGP, émargement) se gère dans l’onglet
                  Sécurité.
                </p>
              </Section>
              <Section title="Situation">
                <Field label="Statut">
                  <select
                    name="employmentStatus"
                    className="native-select w-full"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="actif">En poste</option>
                    <option value="parti">Parti</option>
                  </select>
                </Field>
                {status === "parti" && (
                  <>
                    <Field label="Date de départ *">
                      <Input
                        name="departureDate"
                        type="date"
                        required
                        defaultValue={str(x, "departure_date")}
                      />
                    </Field>
                    <Field label="Motif" wide>
                      <Input name="departureReason" defaultValue={str(x, "departure_reason")} />
                    </Field>
                  </>
                )}
                <Field label="Notes (privées)" wide>
                  <Input name="notes" defaultValue={str(x, "notes")} />
                </Field>
              </Section>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="text-sm text-success">
                  {notice}
                </p>
              )}
              <div className="flex gap-2">
                <Button disabled={busy}>
                  {current ? "Enregistrer la fiche" : "Créer le salarié"}
                </Button>
                <Button type="button" variant="outline" onClick={onClose}>
                  Fermer
                </Button>
              </div>
            </form>
          </TabsContent>

          <TabsContent value="securite">
            <p className="mb-3 text-sm text-muted-foreground">
              Un tableau pour ce salarié : une ligne par habilitation et/ou équipement de
              protection. Les statuts sont calculés d’après vos dates ; rien n’est « à jour » tant
              que vous n’avez pas saisi la date.
            </p>
            <Panel
              title="Suivi sécurité"
              actions={
                <Button size="sm" onClick={() => openItem(null)}>
                  <Plus />
                  Ajouter une ligne
                </Button>
              }
            >
              {safety.error ? (
                <p role="alert" className="p-4">
                  Suivi inaccessible.
                </p>
              ) : (
                <SafetyTable
                  rows={me}
                  showName={false}
                  confirmId={confirmId}
                  onEdit={(r) => openItem(r.item)}
                  onSign={(r) => void toggleSign(r)}
                  onRemove={(r) => void remove(r)}
                />
              )}
            </Panel>
            <p className="mt-3 text-xs text-muted-foreground">
              « Marquer signé » enregistre que le salarié a signé votre feuille d’émargement papier
              (remise de l’EPI, information sécurité) : ce n’est pas une signature électronique.
            </p>
            {error && (
              <p role="alert" className="mt-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </TabsContent>

          <TabsContent value="documents">
            {current && <EmployeeDocuments companyId={company.id} employeeId={current.id} />}
          </TabsContent>

          <TabsContent value="paie">
            {current && (
              <PayrollTab
                employee={current}
                timesheets={timesheets.data ?? []}
                projects={projects.data ?? []}
                today={today}
              />
            )}
          </TabsContent>

          <TabsContent value="activite">
            <KpiGrid>
              <Kpi
                label="Heures sur 30 jours"
                value={`${recent.reduce((s, t) => s + Number(t["hours"] ?? 0), 0)} h`}
              />
              <Kpi
                label="Jours saisis sur 30 jours"
                value={String(recent.reduce((s, t) => s + Number(t["days"] ?? 0), 0))}
              />
              <Kpi label="Pointages enregistrés" value={String(mySheets.length)} />
            </KpiGrid>
            <Panel title="Pointages récents">
              <DataTable
                rows={mySheets.slice(0, 40)}
                cols={[
                  {
                    key: "d",
                    label: "Date",
                    render: (t) => (t["entry_date"] ? fdate(String(t["entry_date"])) : "—"),
                  },
                  {
                    key: "p",
                    label: "Chantier",
                    render: (t) =>
                      projects.data?.find((p) => p.id === t["project_id"])?.name ?? "Non imputé",
                  },
                  {
                    key: "h",
                    label: "Heures",
                    align: "right",
                    render: (t) => `${Number(t["hours"] ?? 0)} h`,
                  },
                  {
                    key: "j",
                    label: "Jours",
                    align: "right",
                    render: (t) => String(Number(t["days"] ?? 0)),
                  },
                  {
                    key: "s",
                    label: "Paiement",
                    render: (t) => String(t["payment_status"] ?? "—"),
                  },
                ]}
              />
            </Panel>
          </TabsContent>
        </Tabs>

        <Dialog
          open={itemOpen}
          onOpenChange={(o) => {
            if (!o && !busy) setItemOpen(false);
          }}
        >
          <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {itemEdit ? "Modifier la ligne de suivi" : "Nouvelle ligne de suivi"}
              </DialogTitle>
              <DialogDescription>
                Une habilitation, un équipement de protection, ou les deux sur la même ligne.
              </DialogDescription>
            </DialogHeader>
            <form key={itemEdit?.id ?? "new-item"} className="space-y-4" onSubmit={submitItem}>
              <fieldset className="rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hasHab}
                      onChange={(e) => setHasHab(e.target.checked)}
                    />
                    Habilitation / titre
                  </label>
                </legend>
                {hasHab && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Titre d’habilitation" wide>
                      <Input
                        name="habTitle"
                        placeholder="CACES R482 B1, habilitation électrique B1V, SST…"
                        defaultValue={itemEdit?.habilitation_title ?? ""}
                      />
                    </Field>
                    <Field label="Échéance du titre (vide = sans limite)">
                      <Input
                        name="habExpires"
                        type="date"
                        defaultValue={itemEdit?.habilitation_expires_on ?? ""}
                      />
                    </Field>
                  </div>
                )}
              </fieldset>
              <fieldset className="rounded-md border p-3">
                <legend className="px-1 text-sm font-medium">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={hasEpi}
                      onChange={(e) => setHasEpi(e.target.checked)}
                    />
                    Équipement de protection (EPI)
                  </label>
                </legend>
                {hasEpi && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Équipement attribué">
                      <Input
                        name="epiName"
                        placeholder="Casque, harnais, chaussures S3…"
                        defaultValue={itemEdit?.epi_name ?? ""}
                      />
                    </Field>
                    <Field label="Norme CE">
                      <Input
                        name="ce"
                        placeholder="EN 397, EN 361, EN ISO 20345…"
                        defaultValue={itemEdit?.ce_standard ?? ""}
                      />
                    </Field>
                    <Field label="Attribué le">
                      <Input
                        name="epiAssigned"
                        type="date"
                        max={today}
                        defaultValue={itemEdit?.epi_assigned_on ?? ""}
                      />
                    </Field>
                    <Field label="Dernière vérification (VGP)">
                      <Input
                        name="epiLast"
                        type="date"
                        defaultValue={itemEdit?.epi_last_check_on ?? ""}
                      />
                    </Field>
                    <Field label="Prochaine vérification (VGP)">
                      <Input
                        name="epiNext"
                        type="date"
                        defaultValue={itemEdit?.epi_next_check_on ?? ""}
                      />
                    </Field>
                  </div>
                )}
              </fieldset>
              {itemEdit?.signed_via === "espace" ? (
                <p className="rounded-md border p-2 text-sm">
                  Signé par le salarié depuis son espace le{" "}
                  {itemEdit.signed_on ? fdate(itemEdit.signed_on) : "—"}. Cette signature ne peut
                  pas être modifiée ; elle sera retirée si vous changez l’habilitation, l’EPI ou les
                  dates.
                </p>
              ) : (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={signed}
                    onChange={(e) => setSigned(e.target.checked)}
                  />
                  Émargement signé sur la feuille papier
                </label>
              )}
              {signed && itemEdit?.signed_via !== "espace" && (
                <Field label="Signé le">
                  <Input
                    name="signedOn"
                    type="date"
                    max={today}
                    defaultValue={itemEdit?.signed_on ?? today}
                  />
                </Field>
              )}
              <Field label="Notes">
                <Input name="itemNotes" maxLength={1000} defaultValue={itemEdit?.notes ?? ""} />
              </Field>
              {itemError && (
                <p role="alert" className="text-sm text-destructive">
                  {itemError}
                </p>
              )}
              <Button disabled={busy}>Enregistrer la ligne</Button>
            </form>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

/** Préparation de paie du mois pour ce salarié, d'après ses pointages et les taux de son contrat. */
function PayrollTab({
  employee,
  timesheets,
  projects,
  today,
}: {
  employee: BusinessRow;
  timesheets: BusinessRow[];
  projects: BusinessRow[];
  today: string;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const t = labourTotals([employee], timesheets, month)[0]!;
  const unit = str(employee, "pay_mode") === "daily" ? "jour" : "heure";
  const rate = Number(employee["pay_rate"] ?? 0),
    employer = Number(employee["employer_rate"] ?? 0);
  function exportCsv() {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = t.entries.map((e) =>
      [
        String(e["entry_date"] ?? ""),
        projects.find((p) => p.id === e["project_id"])?.name ?? "",
        Number(e["hours"] ?? 0),
        Number(e["days"] ?? 0),
        e["payment_status"] === "paid" ? "payé" : "à payer",
      ]
        .map(q)
        .join(";"),
    );
    const blob = new Blob(
      [
        "\uFEFF" +
          [["Date", "Chantier", "Heures", "Jours", "Paiement"].map(q).join(";"), ...rows].join(
            "\r\n",
          ),
      ],
      { type: "text/csv;charset=utf-8" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `paie-${employee.name.replace(/\s+/g, "-")}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label htmlFor="emp-pay-month">Mois</Label>
          <Input
            id="emp-pay-month"
            type="month"
            value={month}
            max={today.slice(0, 7)}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
        <Button variant="outline" onClick={exportCsv} disabled={!t.entries.length}>
          Exporter (CSV)
        </Button>
      </div>
      {rate === 0 && (
        <p role="status" className="text-sm text-amber-700">
          Le salaire brut n’est pas renseigné dans la fiche (onglet Fiche › Rémunération) : les
          montants restent à zéro.
        </p>
      )}
      <KpiGrid>
        <Kpi label={`Heures · ${t.days} jour${t.days > 1 ? "s" : ""}`} value={`${t.hours} h`} />
        <Kpi label="Salaire brut estimé" value={eur(t.wage)} />
        <Kpi label="Coût employeur estimé" value={eur(t.cost)} />
        <Kpi label="Coût restant à payer" value={eur(t.pending)} />
      </KpiGrid>
      <Panel title={`Pointages de ${month}`}>
        <DataTable
          rows={t.entries}
          cols={[
            {
              key: "d",
              label: "Date",
              render: (e) => (e["entry_date"] ? fdate(String(e["entry_date"])) : "—"),
            },
            {
              key: "p",
              label: "Chantier",
              render: (e) => projects.find((p) => p.id === e["project_id"])?.name ?? "Non imputé",
            },
            {
              key: "h",
              label: "Heures",
              align: "right",
              render: (e) => `${Number(e["hours"] ?? 0)} h`,
            },
            {
              key: "j",
              label: "Jours",
              align: "right",
              render: (e) => String(Number(e["days"] ?? 0)),
            },
            {
              key: "s",
              label: "Paiement",
              render: (e) => (
                <Status tone={e["payment_status"] === "paid" ? "success" : "warning"}>
                  {e["payment_status"] === "paid" ? "Payé" : "À payer"}
                </Status>
              ),
            },
          ]}
        />
      </Panel>
      <p className="text-xs text-muted-foreground">
        Taux du contrat : {eur(rate)} brut et {eur(employer)} de coût employeur par {unit}.
        Préparation estimative : elle ne remplace ni un bulletin de paie ni le calcul des
        cotisations, qui relèvent de votre comptable ou de votre logiciel de paie. Les indemnités de
        chantier se voient dans Logistique › Indemnités.
      </p>
    </div>
  );
}
