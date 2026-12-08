import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { BedDouble, LogIn, LogOut, SprayCan, TriangleAlert, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Status } from "./ui";
import { getMyHotelDay, getMyStaffProfile, saveMyStaffProfile, reportIssue, setHousekeepingStatus, setIssueStatus } from "@/lib/hotel-staff.functions";
import { ROLE_LABEL, can } from "@/lib/hotel-roles";

import type { HotelRow as Row } from "@/lib/hotel";
type Loose = { id: string; title: string; priority: string; unit_id: string | null; reported_by: string; details: string; status: string };
const day = (v: unknown) =>
  v
    ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : "—";
const today = () => new Date().toISOString().slice(0, 10);

/** Espace équipe : ménages à faire, arrivées et départs des prochains jours (sans aucun montant). */
export function HotelStaffSpace() {
  const load = useServerFn(getMyHotelDay);
  const save = useServerFn(setHousekeepingStatus), report = useServerFn(reportIssue), fix = useServerFn(setIssueStatus);
  const [msg, setMsg] = useState("");
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-hotel-day"], queryFn: () => load(), retry: false });
  if (q.isPending) return <p role="status">Chargement…</p>;
  if (q.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {q.error.message}
      </p>
    );
  const d = q.data;
  const unit = (id: unknown) => {
    const u = (d.units as Row[]).find((x) => x.id === id);
    return u ? `${String(u.name)} (${String(u.code)})` : "—";
  };
  const t = today();
  const tasks = (d.tasks as Row[]).filter(
    (x) => x.status !== "Conforme" || String(x.planned_on) >= t,
  );
  async function mark(id: string, status: "En cours" | "Conforme" | "À reprendre") {
    const note =
      status === "À reprendre"
        ? (window.prompt("Que faut-il reprendre ou réapprovisionner ?") ?? undefined)
        : undefined;
    await save({ data: { id, status, ...(note !== undefined ? { note } : {}) } });
    await qc.invalidateQueries({ queryKey: ["my-hotel-day"] });
  }
  const card = "rounded-lg border bg-card p-4";
  const role = d.role;
  async function submitIssue(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg("");
    const form = e.currentTarget, f = new FormData(form);
    try {
      await report({ data: { unitId: String(f.get("unit") ?? "") || null, title: String(f.get("title")), details: String(f.get("details") ?? ""), priority: f.get("urgent") === "on" ? "Urgent" : "Normal" } });
      form.reset(); setMsg("Problème signalé. Merci."); await qc.invalidateQueries({ queryKey: ["my-hotel-day"] });
    } catch (x) { setMsg(x instanceof Error ? x.message : "Signalement impossible"); }
  }
  async function setIssue(id: string, status: "En cours" | "Résolu") {
    setMsg(""); try { await fix({ data: { id, status } }); await qc.invalidateQueries({ queryKey: ["my-hotel-day"] }); } catch (x) { setMsg(x instanceof Error ? x.message : "Action impossible"); }
  }
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">
          {d.employeeName ? `Bonjour ${d.employeeName}` : "Mon espace équipe"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {d.companyName} · {ROLE_LABEL[role]}.
        </p>
      </div>

      {can(role, "tasks") && (
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-semibold">
          <SprayCan className="h-4 w-4" /> Ménages & interventions
        </h3>
        {tasks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune intervention prévue.</p>
        ) : (
          tasks.map((x) => (
            <div key={x.id} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{unit(x.unit_id)}</p>
                  <p className="text-sm text-muted-foreground">
                    {day(x.planned_on)} · {String(x.kind)}
                    {x.time_slot ? ` · ${String(x.time_slot)}` : ""}
                    {x.linen ? ` · linge : ${String(x.linen)}` : ""}
                  </p>
                  {x.restock_notes ? (
                    <p className="mt-1 text-sm">{String(x.restock_notes)}</p>
                  ) : null}
                </div>
                <Status
                  tone={
                    x.status === "Conforme"
                      ? "success"
                      : x.status === "À reprendre"
                        ? "danger"
                        : x.status === "En cours"
                          ? "info"
                          : "warning"
                  }
                >
                  {String(x.status)}
                </Status>
              </div>
              {x.status !== "Conforme" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {x.status === "À faire" && (
                    <Button size="sm" variant="outline" onClick={() => mark(x.id, "En cours")}>
                      Je commence
                    </Button>
                  )}
                  <Button size="sm" onClick={() => mark(x.id, "Conforme")}>
                    Terminé, conforme
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => mark(x.id, "À reprendre")}>
                    À reprendre
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </section>
      )}

      {can(role, "issues") && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold"><Wrench className="h-4 w-4" /> Pannes et problèmes à traiter</h3>
          {(d.issues as unknown as Loose[]).length === 0 ? <p className="text-sm text-muted-foreground">Aucun problème en cours.</p> : (d.issues as unknown as Loose[]).map((i) => (
            <div key={i.id} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><p className="font-medium">{String(i.title)}{i.priority === "Urgent" && <span className="ml-2 inline-flex items-center gap-1 text-xs text-destructive"><TriangleAlert className="h-3 w-3" />Urgent</span>}</p><p className="text-sm text-muted-foreground">{unit(i.unit_id)}{i.reported_by ? ` · signalé par ${String(i.reported_by)}` : ""}</p>{i.details ? <p className="mt-1 text-sm">{String(i.details)}</p> : null}</div>
                <Status tone={i.status === "En cours" ? "info" : "warning"}>{String(i.status)}</Status>
              </div>
              {can(role, "fixIssues") && <div className="mt-3 flex gap-2">{i.status === "Ouvert" && <Button size="sm" variant="outline" onClick={() => void setIssue(i.id, "En cours")}>Je m'en occupe</Button>}<Button size="sm" onClick={() => void setIssue(i.id, "Résolu")}>Résolu</Button></div>}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-3">
        <h3 className="flex items-center gap-2 font-semibold"><TriangleAlert className="h-4 w-4" /> Signaler un problème</h3>
        <form onSubmit={submitIssue} className={`${card} space-y-2`}>
          <select name="unit" aria-label="Hébergement concerné" className="native-select w-full" defaultValue=""><option value="">Hébergement (facultatif)</option>{(d.units as Row[]).map((u) => <option key={u.id} value={u.id}>{String(u.name)}</option>)}</select>
          <input name="title" required maxLength={200} aria-label="Problème" placeholder="Ex. fuite sous l'évier, ampoule grillée…" className="w-full rounded border bg-background p-2 text-sm" />
          <textarea name="details" maxLength={2000} rows={2} aria-label="Détails" placeholder="Détails (facultatif)" className="w-full rounded border bg-background p-2 text-sm" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="urgent" />Urgent</label>
          <Button size="sm">Envoyer le signalement</Button>
        </form>
        {msg && <p role="status" className="text-sm">{msg}</p>}
      </section>

      <MyProfile />

      <div className="grid gap-4 md:grid-cols-2">
        {can(role, "arrivals") && (<section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <LogIn className="h-4 w-4" /> Arrivées
          </h3>
          {(d.arrivals as unknown as Row[]).length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune arrivée prévue.</p>
          ) : (
            (d.arrivals as unknown as Row[]).map((b) => (
              <div key={b.id} className={card}>
                <p className="font-medium">
                  {day(b.arrival)} · {String(b.guest_name)}
                </p>
                <p className="flex items-center gap-1 text-sm text-muted-foreground">
                  <BedDouble className="h-3.5 w-3.5" /> {unit(b.unit_id)} ·{" "}
                  {Number(b.adults ?? 0) + Number(b.children ?? 0)} pers. · jusqu'au{" "}
                  {day(b.departure)}
                </p>
                {(b as Row & { expected_arrival?: string }).expected_arrival ? <p className="mt-1 text-sm">Arrivée prévue : {String((b as Row & { expected_arrival?: string }).expected_arrival)}</p> : null}
                <p className="mt-2"><Status tone={(b as Row & { payment_ok?: boolean }).payment_ok === true ? "success" : "danger"}>{(b as Row & { payment_ok?: boolean }).payment_ok === true ? "Séjour payé : clés à remettre" : "Paiement non reçu : ne pas remettre les clés, prévenir le responsable"}</Status></p>
              </div>
            ))
          )}
        </section>)}
        {can(role, "departures") && (<section className="space-y-3">
          <h3 className="flex items-center gap-2 font-semibold">
            <LogOut className="h-4 w-4" /> Départs
          </h3>
          {(d.departures as unknown as Row[]).length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun départ prévu.</p>
          ) : (
            (d.departures as unknown as Row[]).map((b) => (
              <div key={b.id} className={card}>
                <p className="font-medium">
                  {day(b.departure)} · {unit(b.unit_id)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {b.guest_name ? `${String(b.guest_name)} · ` : ""}à préparer pour le ménage de départ
                </p>
              </div>
            ))
          )}
        </section>)}
      </div>
    </div>
  );
}

function MyProfile() {
  const load = useServerFn(getMyStaffProfile), save = useServerFn(saveMyStaffProfile);
  const q = useQuery({ queryKey: ["my-staff-profile"], queryFn: () => load(), retry: false });
  const [msg, setMsg] = useState("");
  if (!q.data) return null;
  const p = q.data;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMsg(""); const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "");
    try { await save({ data: { phone: v("phone"), email: v("email"), emergencyName: v("en"), emergencyPhone: v("ep"), notes: v("notes") } }); setMsg("Profil enregistré."); } catch (x) { setMsg(x instanceof Error ? x.message : "Enregistrement impossible"); }
  }
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Mon profil</h3>
      <div className="rounded-lg border bg-card p-4">
        <p className="font-medium">{p.name}{p.trade ? ` · ${p.trade}` : ""}</p>
        {!p.editable ? <p className="mt-1 text-sm text-muted-foreground">Vos coordonnées sont tenues par votre responsable.</p> : (
          <form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-2">
            <input name="phone" aria-label="Téléphone" placeholder="Téléphone" maxLength={40} defaultValue={p.phone} className="rounded border bg-background p-2 text-sm" />
            <input name="email" type="email" aria-label="E-mail" placeholder="E-mail" maxLength={200} defaultValue={p.email} className="rounded border bg-background p-2 text-sm" />
            <input name="en" aria-label="Personne à prévenir en cas d'urgence" placeholder="Personne à prévenir en cas d'urgence" maxLength={100} defaultValue={p.emergencyName} className="rounded border bg-background p-2 text-sm" />
            <input name="ep" aria-label="Téléphone d'urgence" placeholder="Téléphone d'urgence" maxLength={40} defaultValue={p.emergencyPhone} className="rounded border bg-background p-2 text-sm" />
            <textarea name="notes" aria-label="Disponibilités et remarques" placeholder="Disponibilités, remarques" rows={2} maxLength={1000} defaultValue={p.notes} className="rounded border bg-background p-2 text-sm sm:col-span-2" />
            <div className="sm:col-span-2"><Button size="sm">Enregistrer mon profil</Button>{msg && <span role="status" className="ml-3 text-sm">{msg}</span>}</div>
          </form>
        )}
      </div>
    </section>
  );
}
