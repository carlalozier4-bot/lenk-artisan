import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ChevronLeft, ChevronRight, Mail, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader, Panel } from "./ui";
import { useAutoRefs } from "./AutoModule";
import { useAutoSettings } from "./AutoViews";
import { ClientVehiclePicker, errMsg, selectCls } from "./GarageShared";
import {
  deleteAppointment,
  listAppointments,
  listGarageQuotes,
  saveAppointment,
  type Appointment,
} from "@/lib/garage.functions";
import {
  addDays,
  conflicts,
  isoToParis,
  mondayOf,
  parisToIso,
  parisToday,
  type Workshop,
} from "@/lib/garage";
import { DEFAULT_AUTO_SETTINGS } from "@/lib/auto";
import type { Company } from "@/types/btp";

const STATUSES = ["Demandé", "Confirmé", "Véhicule déposé", "Terminé", "Annulé", "Absent"] as const;
const START_H = 7,
  END_H = 20,
  ROW = 44;
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const hm = (iso: string) => isoToParis(iso).slice(11, 16);
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const color = (w: string, mine: boolean) =>
  w === "Carrosserie"
    ? mine
      ? "border-l-[#C8782A] bg-[#C8782A]/15"
      : "border-l-[#C8782A]/50 bg-[#C8782A]/5 opacity-70"
    : mine
      ? "border-l-primary bg-primary/10"
      : "border-l-primary/50 bg-primary/5 opacity-70";

export type ApptDraft = Partial<Appointment> & { workshop: Workshop };

/** Fenêtre de rendez-vous, partagée par les agendas et les devis (« Prendre rendez-vous »). */
export function AppointmentDialog({
  company,
  draft,
  onClose,
  onSaved,
}: {
  company: Company;
  draft: ApptDraft | null;
  onClose: () => void;
  onSaved?: (msg: string) => void;
}) {
  const refs = useAutoRefs(company.id, [
    "auto_parties",
    "auto_customer_vehicles",
    "auto_garage_cars",
  ]);
  const settings = useAutoSettings(company.id);
  const s = settings.data ?? DEFAULT_AUTO_SETTINGS;
  const quotesFn = useServerFn(listGarageQuotes);
  const quotes = useQuery({
    queryKey: ["garage-quotes", company.id, draft?.workshop ?? "all"],
    queryFn: () => quotesFn({ data: { companyId: company.id, workshop: draft!.workshop } }),
    enabled: Boolean(draft),
  });
  const save = useServerFn(saveAppointment),
    remove = useServerFn(deleteAppointment),
    qc = useQueryClient();
  const [clientId, setClientId] = useState(draft?.client_id ?? ""),
    [vehicleId, setVehicleId] = useState(draft?.customer_vehicle_id ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const start = draft?.starts_at ? isoToParis(draft.starts_at) : `${parisToday()}T09:00`;
  const minutes =
    draft?.starts_at && draft.ends_at
      ? Math.round((Date.parse(draft.ends_at) - Date.parse(draft.starts_at)) / 60000)
      : s.appointment_minutes;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      const startsAt = parisToIso(String(f.get("start")));
      const dur = Math.max(10, Number(f.get("minutes")) || s.appointment_minutes);
      const r = await save({
        data: {
          companyId: company.id,
          ...(draft.id ? { id: draft.id } : {}),
          values: {
            workshop: String(f.get("workshop")) as Workshop,
            client_id: clientId || null,
            client_name: String(f.get("client_name") ?? ""),
            client_email: String(f.get("client_email") ?? ""),
            client_phone: String(f.get("client_phone") ?? ""),
            customer_vehicle_id: vehicleId || null,
            vehicle_label: "",
            starts_at: startsAt,
            ends_at: new Date(Date.parse(startsAt) + dur * 60000).toISOString(),
            service: String(f.get("service") ?? ""),
            quote_id: String(f.get("quote_id") ?? "") || null,
            courtesy_car_id: String(f.get("courtesy_car_id") ?? "") || null,
            status: String(f.get("status")) as (typeof STATUSES)[number],
            sms_consent: f.get("sms_consent") === "on",
            notes: String(f.get("notes") ?? ""),
          },
          notify: f.get("notify") === "on",
        },
      });
      await qc.invalidateQueries({ queryKey: ["garage-appts", company.id] });
      onSaved?.(
        `Rendez-vous ${r.appointment.ref} enregistré.` +
          (r.emailed
            ? ` E-mail ${draft.id ? "de changement d'horaire" : "de confirmation"} envoyé à ${r.appointment.client_email}.`
            : r.mailError
              ? ` E-mail non envoyé : ${r.mailError}`
              : ""),
      );
      onClose();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  async function del() {
    if (!draft?.id || !window.confirm("Supprimer ce rendez-vous ?")) return;
    setBusy(true);
    try {
      await remove({ data: { companyId: company.id, id: draft.id } });
      await qc.invalidateQueries({ queryKey: ["garage-appts", company.id] });
      onClose();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  const cars = (refs.data?.auto_garage_cars ?? []).filter((c) => c.usage !== "Location");
  const client = refs.data?.auto_parties?.find((p) => p.id === clientId);
  return (
    <Dialog open={Boolean(draft)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {draft?.id ? `Rendez-vous ${draft.ref ?? ""}` : "Nouveau rendez-vous"}
          </DialogTitle>
          <DialogDescription>
            Le client reçoit un e-mail de confirmation, puis un rappel la veille s'il a donné son
            e-mail.
          </DialogDescription>
        </DialogHeader>
        {draft && (
          <form
            key={draft.id ?? draft.starts_at ?? "new"}
            className="space-y-4"
            onSubmit={(e) => void submit(e)}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="ap-ws">Atelier</Label>
                <select
                  id="ap-ws"
                  name="workshop"
                  className={selectCls}
                  defaultValue={draft.workshop}
                >
                  <option>Mécanique</option>
                  <option>Carrosserie</option>
                </select>
              </div>
              <div>
                <Label htmlFor="ap-start">Début</Label>
                <Input
                  id="ap-start"
                  name="start"
                  type="datetime-local"
                  step={900}
                  defaultValue={start}
                  required
                />
              </div>
              <div>
                <Label htmlFor="ap-min">Durée (minutes)</Label>
                <Input
                  id="ap-min"
                  name="minutes"
                  type="number"
                  min={10}
                  step={15}
                  defaultValue={minutes}
                />
              </div>
            </div>
            <ClientVehiclePicker
              companyId={company.id}
              refs={refs.data}
              clientId={clientId}
              vehicleId={vehicleId}
              onChange={(c, v) => {
                setClientId(c);
                setVehicleId(v);
              }}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="ap-name">Nom affiché</Label>
                <Input
                  id="ap-name"
                  name="client_name"
                  key={`n-${clientId}`}
                  defaultValue={
                    draft.client_id === clientId
                      ? (draft.client_name ?? "")
                      : String(client?.name ?? "")
                  }
                  placeholder="Repris du client"
                />
              </div>
              <div>
                <Label htmlFor="ap-mail">E-mail</Label>
                <Input
                  id="ap-mail"
                  name="client_email"
                  type="email"
                  key={`m-${clientId}`}
                  defaultValue={
                    draft.client_id === clientId
                      ? (draft.client_email ?? "")
                      : String(client?.email ?? "")
                  }
                />
              </div>
              <div>
                <Label htmlFor="ap-tel">Téléphone</Label>
                <Input
                  id="ap-tel"
                  name="client_phone"
                  key={`t-${clientId}`}
                  defaultValue={
                    draft.client_id === clientId
                      ? (draft.client_phone ?? "")
                      : String(client?.phone ?? "")
                  }
                />
              </div>
            </div>
            <div>
              <Label htmlFor="ap-svc">Travaux prévus</Label>
              <Input
                id="ap-svc"
                name="service"
                defaultValue={draft.service ?? ""}
                placeholder="ex. vidange + plaquettes avant"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="ap-quote">Devis lié</Label>
                <select
                  id="ap-quote"
                  name="quote_id"
                  className={selectCls}
                  defaultValue={draft.quote_id ?? ""}
                >
                  <option value="">—</option>
                  {(quotes.data ?? [])
                    .filter((q) => q.status !== "Refusé")
                    .map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.ref} · {q.client_name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <Label htmlFor="ap-car">Véhicule de courtoisie</Label>
                <select
                  id="ap-car"
                  name="courtesy_car_id"
                  className={selectCls}
                  defaultValue={draft.courtesy_car_id ?? ""}
                >
                  <option value="">—</option>
                  {cars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {[c.plate, c.make, c.model].filter(Boolean).join(" ")} ({String(c.status)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="ap-st">Statut</Label>
                <select
                  id="ap-st"
                  name="status"
                  className={selectCls}
                  defaultValue={draft.status ?? "Confirmé"}
                >
                  {STATUSES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="ap-notes">Remarques</Label>
              <Textarea id="ap-notes" name="notes" rows={2} defaultValue={draft.notes ?? ""} />
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="notify"
                  defaultChecked={s.reminder_email}
                  className="h-4 w-4"
                />
                <Mail className="h-4 w-4" /> Envoyer l'e-mail au client
              </label>
              <label
                className="flex items-center gap-2"
                title="Les SMS de rappel arrivent dans une prochaine mise à jour"
              >
                <input
                  type="checkbox"
                  name="sms_consent"
                  defaultChecked={draft.sms_consent ?? false}
                  className="h-4 w-4"
                />
                Accepte un SMS de rappel (prochainement)
              </label>
            </div>
            {draft.id && (
              <p className="text-xs text-muted-foreground">
                {draft.confirmation_sent_at ? "Confirmation envoyée. " : ""}
                {draft.reminder_sent_at ? "Rappel envoyé." : ""}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              {draft.id ? (
                <Button type="button" variant="outline" disabled={busy} onClick={() => void del()}>
                  Supprimer
                </Button>
              ) : (
                <span />
              )}
              <Button disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Lanes : rendez-vous qui se chevauchent côte à côte dans une même journée. */
function lanes(list: Appointment[]) {
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...list].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  let group: Appointment[] = [],
    groupEnd = 0;
  const flush = () => {
    const ends: number[] = [];
    const lane = new Map<string, number>();
    for (const a of group) {
      let i = ends.findIndex((e) => e <= Date.parse(a.starts_at));
      if (i < 0) i = ends.length;
      ends[i] = Date.parse(a.ends_at);
      lane.set(a.id, i);
    }
    for (const a of group) out.set(a.id, { lane: lane.get(a.id)!, of: ends.length });
    group = [];
  };
  for (const a of sorted) {
    if (group.length && Date.parse(a.starts_at) >= groupEnd) flush();
    group.push(a);
    groupEnd = Math.max(groupEnd, Date.parse(a.ends_at));
  }
  if (group.length) flush();
  return out;
}

/**
 * Agenda d'un atelier. Les deux agendas (mécanique, carrosserie) lisent les mêmes rendez-vous :
 * ceux de l'autre atelier s'affichent en transparence et les conflits (même véhicule attendu
 * dans les deux ateliers, même véhicule de courtoisie) sont signalés.
 */
export function GarageAgenda({
  company,
  workshop,
  mixed,
}: {
  company: Company;
  workshop: Workshop;
  mixed: boolean;
}) {
  const list = useServerFn(listAppointments);
  const [monday, setMonday] = useState(mondayOf(parisToday()));
  const [showOther, setShowOther] = useState(mixed);
  const [draft, setDraft] = useState<ApptDraft | null>(null);
  const [msg, setMsg] = useState("");
  const from = parisToIso(`${monday}T00:00`),
    to = parisToIso(`${addDays(monday, 7)}T00:00`);
  const q = useQuery({
    queryKey: ["garage-appts", company.id, monday],
    queryFn: () => list({ data: { companyId: company.id, from, to } }),
  });
  const all = useMemo(() => q.data ?? [], [q.data]);
  const visible = all.filter((a) => a.workshop === workshop || (mixed && showOther));
  const issues = conflicts(all);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const showSunday = visible.some((a) => isoToParis(a.starts_at).slice(0, 10) === days[6]);
  const shown = showSunday ? days : days.slice(0, 6);
  const other: Workshop = workshop === "Mécanique" ? "Carrosserie" : "Mécanique";
  const mine = all.filter(
    (a) => a.workshop === workshop && !["Annulé", "Absent"].includes(a.status),
  );
  const today = parisToday();

  const open = (day: string, hour: number) =>
    setDraft({ workshop, starts_at: parisToIso(`${day}T${String(hour).padStart(2, "0")}:00`) });

  return (
    <div className="space-y-6">
      <PageHeader
        pole="Atelier client"
        title={`Agenda ${workshop.toLowerCase()}`}
        description={
          mixed
            ? `Rendez-vous de l'atelier ${workshop.toLowerCase()}. Les rendez-vous ${other.toLowerCase()} apparaissent en transparence : un même véhicule ne peut pas être attendu dans les deux ateliers en même temps.`
            : `Rendez-vous de l'atelier ${workshop.toLowerCase()}. Le client reçoit une confirmation par e-mail, puis un rappel la veille.`
        }
        actions={
          <Button onClick={() => setDraft({ workshop })}>
            <Plus /> Nouveau rendez-vous
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Semaine précédente"
          onClick={() => setMonday(addDays(monday, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="sm" onClick={() => setMonday(mondayOf(today))}>
          Cette semaine
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Semaine suivante"
          onClick={() => setMonday(addDays(monday, 7))}
        >
          <ChevronRight />
        </Button>
        <span className="text-sm font-medium">
          Semaine du {dayLabel(monday)} au {dayLabel(addDays(monday, 6))}
        </span>
        <span className="ml-auto text-sm text-muted-foreground">
          {mine.length} rendez-vous {workshop.toLowerCase()} cette semaine
        </span>
        {mixed && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showOther}
              onChange={(e) => setShowOther(e.target.checked)}
              className="h-4 w-4"
            />
            Voir l'agenda {other.toLowerCase()}
          </label>
        )}
      </div>
      {msg && (
        <p role="status" className="text-sm">
          {msg}
        </p>
      )}
      {issues.length > 0 && (
        <div className="space-y-1 rounded-lg border border-warning bg-warning/10 p-3 text-sm">
          {issues.map((c, i) => (
            <p key={i} className="flex gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-warning" />
              <span>
                {c.reason} ({c.a.ref} · {c.b.ref})
              </span>
            </p>
          ))}
        </div>
      )}
      <Panel title="Semaine">
        {q.isPending ? (
          <p role="status">Chargement…</p>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <div
                className="grid min-w-[760px]"
                style={{ gridTemplateColumns: `48px repeat(${shown.length}, 1fr)` }}
              >
                <div />
                {shown.map((d, i) => (
                  <div
                    key={d}
                    className={`border-b px-2 pb-1 text-center text-xs font-medium ${d === today ? "text-primary" : ""}`}
                  >
                    {DAYS[i]} {dayLabel(d)}
                  </div>
                ))}
                <div className="relative">
                  {Array.from({ length: END_H - START_H }, (_, h) => (
                    <div
                      key={h}
                      style={{ height: ROW }}
                      className="pr-1 text-right text-[10px] text-muted-foreground"
                    >
                      {START_H + h}h
                    </div>
                  ))}
                </div>
                {shown.map((d) => {
                  const dayAppts = visible.filter(
                    (a) => isoToParis(a.starts_at).slice(0, 10) === d,
                  );
                  const lane = lanes(dayAppts);
                  return (
                    <div
                      key={d}
                      className="relative border-l"
                      style={{ height: ROW * (END_H - START_H) }}
                    >
                      {Array.from({ length: END_H - START_H }, (_, h) => (
                        <button
                          key={h}
                          type="button"
                          aria-label={`Nouveau rendez-vous le ${dayLabel(d)} à ${START_H + h} h`}
                          className="block w-full border-b border-dashed border-border/60 hover:bg-accent/40"
                          style={{ height: ROW }}
                          onClick={() => open(d, START_H + h)}
                        />
                      ))}
                      {dayAppts.map((a) => {
                        const local = isoToParis(a.starts_at);
                        const startMin =
                          Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
                        const dur = (Date.parse(a.ends_at) - Date.parse(a.starts_at)) / 60000;
                        const top = Math.max(0, ((startMin - START_H * 60) / 60) * ROW);
                        const height = Math.max(22, (dur / 60) * ROW - 2);
                        const l = lane.get(a.id) ?? { lane: 0, of: 1 };
                        const isMine = a.workshop === workshop;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => setDraft(a)}
                            className={`absolute overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm ${color(a.workshop, isMine)} ${["Annulé", "Absent"].includes(a.status) ? "line-through opacity-50" : ""}`}
                            style={{
                              top,
                              height,
                              left: `calc(${(l.lane / l.of) * 100}% + 2px)`,
                              width: `calc(${100 / l.of}% - 4px)`,
                            }}
                            title={`${a.workshop} · ${a.client_name} · ${a.vehicle_label}`}
                          >
                            <span className="font-semibold">
                              {hm(a.starts_at)} {a.client_name}
                            </span>
                            <span className="block truncate">{a.vehicle_label}</span>
                            <span className="block truncate text-muted-foreground">
                              {isMine ? a.service : a.workshop}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="space-y-3 md:hidden">
              {shown.map((d, i) => {
                const dayAppts = visible.filter((a) => isoToParis(a.starts_at).slice(0, 10) === d);
                return (
                  <div key={d}>
                    <p className={`text-sm font-medium ${d === today ? "text-primary" : ""}`}>
                      {DAYS[i]} {dayLabel(d)}
                    </p>
                    {dayAppts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Aucun rendez-vous</p>
                    ) : (
                      dayAppts.map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => setDraft(a)}
                          className={`mt-1 block w-full rounded-md border-l-4 px-2 py-1 text-left text-sm ${color(a.workshop, a.workshop === workshop)}`}
                        >
                          {hm(a.starts_at)}–{hm(a.ends_at)} · {a.client_name} · {a.vehicle_label}
                          {a.workshop !== workshop && ` (${a.workshop})`}
                        </button>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Panel>
      <AppointmentDialog
        key={draft ? (draft.id ?? draft.starts_at ?? "new") : "closed"}
        company={company}
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={setMsg}
      />
    </div>
  );
}
