import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Plus } from "lucide-react";
import { listBusiness } from "@/lib/btp.functions";
import { listTrips, removeTrip, saveTrip, type Trip } from "@/lib/mileage.functions";
import { BAREME_YEAR, co2Kg, tripAmounts, type VehicleCost } from "@/lib/mileage";
import { detailsOf, num, text } from "@/lib/fleet";
import { eur, fdate } from "@/lib/fmt";
import type { BusinessRow, Company } from "@/types/btp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, Kpi, KpiGrid, Panel, Status } from "./ui";

const todayParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const vehicleLabel = (v: BusinessRow) => { const d = detailsOf(v); return [text(d["plate"]), [text(d["brand"]), text(d["model"])].filter(Boolean).join(" ") || v.name].filter(Boolean).join(" · "); };
const costOf = (v: BusinessRow): VehicleCost => { const d = detailsOf(v); return { ownership: d["ownership"] === "personnel" ? "personnel" : "societe", cv: num(d["cv"]), electric: d["energy"] === "electrique", costPerKm: num(d["costPerKm"]) }; };
const csvCell = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;

/** Frais kilométriques : trajets par véhicule (immatriculation, CV, énergie reportés de la fiche), barème fiscal ou coût réel au km. */
export function MileageWorkspace({ company }: { company: Company }) {
  const list = useServerFn(listBusiness), readTrips = useServerFn(listTrips), saveFn = useServerFn(saveTrip), removeFn = useServerFn(removeTrip), qc = useQueryClient();
  const today = todayParis();
  const [year, setYear] = useState(Number(today.slice(0, 4))), [vehicleFilter, setVehicleFilter] = useState("");
  const [open, setOpen] = useState(false), [editing, setEditing] = useState<Trip | null>(null), [vehicleId, setVehicleId] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [confirmId, setConfirmId] = useState("");
  const vehicles = useQuery({ queryKey: ["business", company.id, "vehicles"], queryFn: () => list({ data: { companyId: company.id, table: "vehicles" } }) });
  const projects = useQuery({ queryKey: ["business", company.id, "projects"], queryFn: () => list({ data: { companyId: company.id, table: "projects" } }) });
  const employees = useQuery({ queryKey: ["business", company.id, "employees"], queryFn: () => list({ data: { companyId: company.id, table: "employees" } }) });
  const trips = useQuery({ queryKey: ["trips", company.id, year], queryFn: () => readTrips({ data: { companyId: company.id, year } }) });

  const byId = useMemo(() => new Map((vehicles.data ?? []).map((v) => [v.id, v])), [vehicles.data]);
  const amounts = useMemo(() => tripAmounts(trips.data ?? [], new Map((vehicles.data ?? []).map((v) => [v.id, costOf(v)]))), [trips.data, vehicles.data]);
  const shown = (trips.data ?? []).filter((t) => !vehicleFilter || t.vehicle_id === vehicleFilter);
  const co2 = shown.reduce((s, t) => s + co2Kg(t.km, text(detailsOf((vehicles.data ?? []).find((v) => v.id === t.vehicle_id) ?? ({} as BusinessRow))["energy"])), 0);
  const totalKm = shown.reduce((s, t) => s + t.km, 0), total = shown.reduce((s, t) => s + (amounts.get(t.id) ?? 0), 0);
  const selected = byId.get(vehicleId);
  const sd = selected ? detailsOf(selected) : null;

  function openForm(t: Trip | null) { setEditing(t); setVehicleId(t?.vehicle_id ?? vehicleFilter ?? ""); setError(""); setOpen(true); }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError("");
    const f = new FormData(e.currentTarget), t = (k: string) => String(f.get(k) ?? "");
    try {
      await saveFn({ data: { companyId: company.id, ...(editing ? { id: editing.id } : {}), vehicleId, tripDate: t("tripDate"), driver: t("driver"), projectId: t("projectId") || null, fromPlace: t("fromPlace"), toPlace: t("toPlace"), km: Number(t("km")), purpose: t("purpose") } });
      await qc.invalidateQueries({ queryKey: ["trips", company.id] }); setOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Enregistrement impossible";
      try { const p = JSON.parse(msg) as Array<{ message?: string }>; setError(p.map((x) => x.message).filter(Boolean).join(" · ") || msg); } catch { setError(msg); }
    } finally { setBusy(false); }
  }
  async function remove(t: Trip) {
    if (confirmId !== t.id) { setConfirmId(t.id); return; }
    try { await removeFn({ data: { companyId: company.id, id: t.id } }); setConfirmId(""); await qc.invalidateQueries({ queryKey: ["trips", company.id] }); } catch (err) { setError(err instanceof Error ? err.message : "Suppression impossible"); }
  }
  function exportCsv() {
    const head = ["Date", "Véhicule", "Immatriculation", "Puissance fiscale (CV)", "Énergie", "Usage", "Conducteur", "Chantier", "Départ", "Arrivée", "Motif", "Km", "Montant (€)"];
    const lines = [...shown].sort((a, b) => a.trip_date.localeCompare(b.trip_date)).map((t) => {
      const v = byId.get(t.vehicle_id), d = v ? detailsOf(v) : {};
      return [t.trip_date, v ? [text(d["brand"]), text(d["model"])].filter(Boolean).join(" ") || v.name : "", text(d["plate"]), num(d["cv"]), text(d["energy"]), d["ownership"] === "personnel" ? "personnel (barème)" : "société (frais réels)", t.driver, projects.data?.find((p) => p.id === t.project_id)?.name ?? "", t.from_place, t.to_place, t.purpose, String(t.km).replace(".", ","), String(amounts.get(t.id) ?? 0).replace(".", ",")].map(csvCell).join(";");
    });
    const blob = new Blob(["﻿" + [head.map(csvCell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `frais-kilometriques-${year}.csv`; a.click(); URL.revokeObjectURL(a.href);
  }

  const noVehicle = !vehicles.isPending && (vehicles.data ?? []).length === 0;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div><Label htmlFor="km-year">Année</Label><select id="km-year" className="native-select" value={year} onChange={(e) => setYear(Number(e.target.value))}>{[0, 1, 2, 3].map((o) => <option key={o}>{Number(today.slice(0, 4)) - o}</option>)}</select></div>
          <div><Label htmlFor="km-veh">Véhicule</Label><select id="km-veh" className="native-select" value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)}><option value="">Tous les véhicules</option>{(vehicles.data ?? []).map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>)}</select></div>
        </div>
        <div className="flex gap-2"><Button variant="outline" onClick={exportCsv} disabled={!shown.length}><Download />Exporter (CSV)</Button><Button onClick={() => openForm(null)} disabled={noVehicle}><Plus />Ajouter un trajet</Button></div>
      </div>
      {noVehicle && <p role="status" className="mb-4 rounded-md border p-3 text-sm">Ajoutez d’abord un véhicule (onglet Véhicules, ou Parc & Locations) : l’immatriculation, la puissance fiscale et l’énergie y sont renseignées et reportées ici.</p>}
      <KpiGrid>
        <Kpi label={`Kilomètres ${year}`} value={`${totalKm.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} km`} />
        <Kpi label="Frais kilométriques" value={eur(total)} />
        <Kpi label="Trajets" value={String(shown.length)} />
        <Kpi label="Bilan carbone estimé" value={`${(Math.round(co2 * 10) / 10).toLocaleString("fr-FR")} kg CO2e`} hint="Selon l’énergie de chaque véhicule (ordre de grandeur)" tone="success" />
      </KpiGrid>
      <Panel title="Registre des trajets">
        {trips.error ? <p role="alert" className="p-4">Trajets inaccessibles.</p> : shown.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucun trajet pour cette sélection.</p> : (
          <DataTable rows={shown} cols={[
            { key: "d", label: "Date", render: (t) => fdate(t.trip_date) },
            { key: "v", label: "Véhicule", render: (t) => { const v = byId.get(t.vehicle_id); return v ? vehicleLabel(v) : "Véhicule supprimé"; } },
            { key: "u", label: "Usage", render: (t) => { const v = byId.get(t.vehicle_id); if (!v) return "—"; const d = detailsOf(v); return d["ownership"] === "personnel" ? <Status tone="info">Barème {BAREME_YEAR} · {num(d["cv"])} CV</Status> : <Status tone="neutral">Frais réels · {num(d["costPerKm"]) ? `${String(num(d["costPerKm"])).replace(".", ",")} €/km` : "€/km non renseigné"}</Status>; } },
            { key: "dr", label: "Conducteur", render: (t) => t.driver || "—" },
            { key: "p", label: "Chantier", render: (t) => projects.data?.find((p) => p.id === t.project_id)?.name ?? "—" },
            { key: "r", label: "Trajet", render: (t) => [t.from_place, t.to_place].filter(Boolean).join(" → ") || "—" },
            { key: "km", label: "Km", align: "right", render: (t) => t.km.toLocaleString("fr-FR", { maximumFractionDigits: 1 }) },
            { key: "a", label: "Montant", align: "right", render: (t) => eur(amounts.get(t.id) ?? 0) },
            { key: "x", label: "", render: (t) => <span className="inline-flex gap-1"><Button size="sm" variant="outline" onClick={() => openForm(t)}>Modifier</Button><Button size="sm" variant={confirmId === t.id ? "destructive" : "outline"} onClick={() => void remove(t)}>{confirmId === t.id ? "Confirmer" : "Supprimer"}</Button></span> },
          ]} />
        )}
      </Panel>
      <p className="mt-3 text-xs text-muted-foreground">Véhicule personnel : barème fiscal {BAREME_YEAR} (service-public.gouv.fr) appliqué au cumul annuel de kilomètres du véhicule, réparti entre les trajets. Véhicule de la société : kilomètres × coût réel au km saisi dans la fiche du véhicule. Les montants sont indicatifs : à valider avec votre comptable.</p>

      <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) setOpen(false); }}>
        <DialogContent className="max-h-[92dvh] max-w-xl overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Modifier le trajet" : "Nouveau trajet"}</DialogTitle><DialogDescription>Le véhicule, son immatriculation et sa puissance fiscale viennent de sa fiche.</DialogDescription></DialogHeader>
          <form key={editing?.id ?? "new-trip"} className="space-y-3" onSubmit={submit}>
            <div><Label htmlFor="trip-vehicle">Véhicule *</Label><select id="trip-vehicle" className="native-select w-full" required value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}><option value="">Choisir</option>{(vehicles.data ?? []).map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>)}</select></div>
            {selected && sd && <p className="rounded-md border bg-muted/40 p-2 text-xs">Immatriculation <strong>{text(sd["plate"]) || "non renseignée"}</strong> · {[text(sd["brand"]), text(sd["model"])].filter(Boolean).join(" ") || selected.name} · {num(sd["cv"]) ? `${num(sd["cv"])} CV` : "CV non renseignés"} · {text(sd["energy"]) || "énergie non renseignée"} · {sd["ownership"] === "personnel" ? "véhicule personnel (barème fiscal)" : "véhicule société (frais réels)"}{sd["ownership"] === "personnel" && !num(sd["cv"]) ? " — renseignez les CV dans la fiche pour calculer le barème" : ""}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="trip-date">Date *</Label><Input id="trip-date" name="tripDate" type="date" required max={today} defaultValue={editing?.trip_date ?? today} /></div>
              <div><Label htmlFor="trip-km">Kilomètres *</Label><Input id="trip-km" name="km" type="number" required min="0.1" max="5000" step="0.1" defaultValue={editing?.km ?? ""} /></div>
              <div><Label htmlFor="trip-driver">Conducteur</Label><Input id="trip-driver" name="driver" list="trip-drivers" maxLength={120} defaultValue={editing?.driver ?? ""} /><datalist id="trip-drivers">{(employees.data ?? []).map((e) => <option key={e.id} value={e.name} />)}</datalist></div>
              <div><Label htmlFor="trip-project">Chantier</Label><select id="trip-project" name="projectId" className="native-select w-full" defaultValue={editing?.project_id ?? ""}><option value="">Aucun</option>{(projects.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
              <div><Label htmlFor="trip-from">Départ</Label><Input id="trip-from" name="fromPlace" maxLength={160} defaultValue={editing?.from_place ?? ""} /></div>
              <div><Label htmlFor="trip-to">Arrivée</Label><Input id="trip-to" name="toPlace" maxLength={160} defaultValue={editing?.to_place ?? ""} /></div>
            </div>
            <div><Label htmlFor="trip-purpose">Motif professionnel</Label><Input id="trip-purpose" name="purpose" maxLength={300} placeholder="Visite de chantier, livraison de matériaux…" defaultValue={editing?.purpose ?? ""} /></div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button disabled={busy || !vehicleId}>Enregistrer le trajet</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
