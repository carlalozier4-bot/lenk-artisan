import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  BedDouble,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Euro,
  Percent,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, Gauge, Kpi, KpiGrid, PageHeader, Panel, Status } from "./ui";
import { day, useHotelRefs } from "./HotelModule";
import {
  getHotelSettings,
  repriceUpcoming,
  saveHotelSettings,
  type HotelSettings,
} from "@/lib/hotel.functions";
import { CLASSIFICATIONS, supplyStatus, type HotelRow } from "@/lib/hotel";
import {
  findOverbookings,
  occupancyKpis,
  planningGrid,
  touristTaxReturn,
  type BookingLite,
} from "@/lib/hotel-pricing";
import { eur } from "@/lib/fmt";
import type { Company } from "@/types/btp";

const num = (v: unknown) => Number(v ?? 0) || 0;
const iso = (d: Date) => d.toISOString().slice(0, 10);
type LiteRow = BookingLite & {
  row: HotelRow;
  tourist_tax_collected_by_channel: boolean;
  security_deposit: number;
  security_deposit_status: string;
};
const n0 = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const lite = (rows: HotelRow[]): LiteRow[] =>
  rows.map((r) => ({
    row: r,
    id: r.id,
    ref: r.ref === null || r.ref === undefined ? null : String(r.ref),
    unit_id: String(r.unit_id),
    arrival: String(r.arrival),
    departure: String(r.departure),
    status: String(r.status),
    guest_name: r.guest_name === null || r.guest_name === undefined ? null : String(r.guest_name),
    nights_amount: n0(r.nights_amount),
    total_ttc: n0(r.total_ttc),
    tourist_tax: n0(r.tourist_tax),
    commission: n0(r.commission),
    net_amount: n0(r.net_amount),
    payment_status:
      r.payment_status === null || r.payment_status === undefined ? null : String(r.payment_status),
    channel_id: r.channel_id === null || r.channel_id === undefined ? null : String(r.channel_id),
    tourist_tax_collected_by_channel: Boolean(r.tourist_tax_collected_by_channel),
    security_deposit: Number(r.security_deposit ?? 0),
    security_deposit_status: String(r.security_deposit_status ?? ""),
  }));
const monthLabel = (y: number, m: number) =>
  new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

export function useHotelSettings(companyId: string) {
  const read = useServerFn(getHotelSettings);
  return useQuery({
    queryKey: ["hotel-settings", companyId],
    queryFn: () => read({ data: { companyId } }),
  });
}

/* ---------------- Tableau de bord ---------------- */

export function HotelDashboard({ company }: { company: Company }) {
  const settings = useHotelSettings(company.id);
  const refs = useHotelRefs(company.id, [
    "hotel_bookings",
    "hotel_units",
    "hotel_housekeeping",
    "hotel_supplies",
    "hotel_channels",
  ]);
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const d = refs.data ?? {};
  const units = (d.hotel_units ?? []).filter((u) => u.active !== false);
  const bookings = lite(d.hotel_bookings ?? []);
  const from = `${ym.y}-${String(ym.m).padStart(2, "0")}-01`;
  const to = ym.m === 12 ? `${ym.y + 1}-01-01` : `${ym.y}-${String(ym.m + 1).padStart(2, "0")}-01`;
  const k = occupancyKpis(bookings, units.length, from, to);
  const target = num(settings.data?.monthly_revenue_target);
  const t = iso(now);
  const in7 = iso(new Date(now.getTime() + 7 * 86_400_000));
  const active = bookings.filter((b) => !["Annulée", "No-show"].includes(b.status));
  const arrivals = active
    .filter((b) => b.arrival >= t && b.arrival <= in7)
    .sort((a, b) => a.arrival.localeCompare(b.arrival));
  const departures = active
    .filter((b) => b.departure >= t && b.departure <= in7)
    .sort((a, b) => a.departure.localeCompare(b.departure));
  const conflicts = findOverbookings(bookings);
  const lowStock = (d.hotel_supplies ?? []).filter(
    (s) => supplyStatus(num(s.stock), num(s.min_threshold)) !== "OK",
  );
  const todo = (d.hotel_housekeeping ?? []).filter(
    (h) => h.status === "À faire" || h.status === "À reprendre",
  );
  const unitName = (id: unknown) =>
    String(
      units.find((u) => u.id === id)?.name ??
        (d.hotel_units ?? []).find((u) => u.id === id)?.name ??
        "—",
    );
  const byChannel = useMemo(() => {
    const m = new Map<string, { n: number; ca: number; com: number }>();
    for (const b of active.filter((x) => x.arrival < to && x.departure > from)) {
      const name = String(
        (d.hotel_channels ?? []).find((c) => c.id === b.channel_id)?.name ?? "Sans canal",
      );
      const v = m.get(name) ?? { n: 0, ca: 0, com: 0 };
      m.set(name, { n: v.n + 1, ca: v.ca + num(b.total_ttc), com: v.com + num(b.commission) });
    }
    return [...m.entries()].map(([name, v]) => ({ id: name, name, ...v }));
  }, [active, d.hotel_channels, from, to]);
  const shift = (delta: number) =>
    setYm(({ y, m }) => {
      const n = m + delta;
      return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n };
    });

  return (
    <>
      <PageHeader
        pole="Pilotage & Finances"
        title={settings.data?.establishment_name || company.name}
        description="Occupation, prix moyen, RevPAR et chiffre d'affaires de la période, calculés depuis vos réservations."
        actions={
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              aria-label="Mois précédent"
              onClick={() => shift(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-36 text-center text-sm font-medium capitalize">
              {monthLabel(ym.y, ym.m)}
            </span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Mois suivant"
              onClick={() => shift(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        }
      />
      {refs.isPending ? (
        <p role="status">Chargement…</p>
      ) : !units.length ? (
        <Panel title="Bienvenue">
          <div className="space-y-3 p-5 text-sm">
            <p>
              Pour démarrer : créez vos hébergements, vos saisons et leurs prix, puis enregistrez
              vos réservations.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link to="/logements">1. Mes hébergements</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/saisons">2. Mes saisons</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/grille-tarifaire">3. Ma grille tarifaire</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/reservations">4. Mes réservations</Link>
              </Button>
            </div>
          </div>
        </Panel>
      ) : (
        <>
          {conflicts.length > 0 && (
            <p
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-md bg-danger-soft p-3 text-sm text-destructive"
            >
              <AlertTriangle className="h-4 w-4" /> Surbooking :{" "}
              {conflicts.map(([a, b]) => `${a.ref} / ${b.ref}`).join(", ")}
            </p>
          )}
          <KpiGrid>
            <Kpi
              label="Taux d'occupation"
              value={`${Math.round(k.occupancy * 1000) / 10} %`}
              hint={`${k.sold_nights} nuitées vendues / ${k.available_nights} disponibles`}
              icon={BedDouble}
            />
            <Kpi label="Prix moyen par nuit (ADR)" value={eur(k.adr)} icon={Euro} />
            <Kpi
              label="RevPAR"
              value={eur(k.revpar)}
              hint="Revenu hébergement par nuit disponible"
              icon={Percent}
            />
            <Kpi
              label="Séjours / durée moyenne"
              value={`${k.bookings} · ${k.average_stay} n.`}
              icon={CalendarCheck}
            />
          </KpiGrid>
          <KpiGrid>
            <Kpi label="CA brut séjours (TTC)" value={eur(k.gross)} />
            <Kpi label="Commissions plateformes" value={eur(k.commissions)} tone="warning" />
            <Kpi
              label="Taxe de séjour collectée"
              value={eur(k.tourist_tax)}
              hint="À reverser, ne vous appartient pas"
            />
            <Kpi label="Revenu net hébergeur" value={eur(k.net)} tone="success" />
          </KpiGrid>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Objectif du mois" subtitle={`${eur(k.gross)} sur ${eur(target)}`}>
              <div className="space-y-2 p-4">
                <Gauge
                  value={target ? Math.min(100, (k.gross / target) * 100) : 0}
                  tone={k.gross >= target ? "success" : "brand"}
                />
                <p className="text-xs text-muted-foreground">
                  Reste à encaisser sur la période : {eur(k.unpaid)}
                </p>
              </div>
            </Panel>
            <Panel title="Par canal de réservation">
              <DataTable
                plain
                rows={byChannel}
                cols={[
                  { key: "name", label: "Canal", render: (r) => r.name },
                  { key: "n", label: "Séjours", align: "right", render: (r) => r.n },
                  { key: "ca", label: "CA TTC", align: "right", render: (r) => eur(r.ca) },
                  { key: "com", label: "Commissions", align: "right", render: (r) => eur(r.com) },
                ]}
              />
            </Panel>
            <Panel title="Arrivées des 7 prochains jours">
              <DataTable
                plain
                rows={arrivals}
                cols={[
                  { key: "d", label: "Arrivée", render: (r) => day(r.arrival) },
                  { key: "g", label: "Voyageur", render: (r) => String(r.guest_name ?? "—") },
                  { key: "u", label: "Hébergement", render: (r) => unitName(r.unit_id) },
                  {
                    key: "p",
                    label: "Paiement",
                    render: (r) => (
                      <Status tone={r.payment_status === "Payée" ? "success" : "warning"}>
                        {String(r.payment_status)}
                      </Status>
                    ),
                  },
                ]}
              />
            </Panel>
            <Panel title="Départs & ménages à prévoir">
              <DataTable
                plain
                rows={departures}
                cols={[
                  { key: "d", label: "Départ", render: (r) => day(r.departure) },
                  { key: "u", label: "Hébergement", render: (r) => unitName(r.unit_id) },
                  { key: "g", label: "Voyageur", render: (r) => String(r.guest_name ?? "—") },
                  {
                    key: "c",
                    label: "Caution",
                    render: (r) =>
                      `${eur(num(r.security_deposit))} · ${String(r.security_deposit_status)}`,
                  },
                ]}
              />
              {todo.length > 0 && (
                <p className="border-t p-3 text-sm">
                  {todo.length} intervention(s) de ménage à faire ou à reprendre ·{" "}
                  <Link to="/menage" className="underline">
                    voir
                  </Link>
                </p>
              )}
            </Panel>
          </div>
          {lowStock.length > 0 && (
            <p className="mt-4 rounded-md bg-warning-soft p-3 text-sm">
              Réassort linge & consommables : {lowStock.map((s) => s.name).join(", ")} ·{" "}
              <Link to="/linge" className="underline">
                voir les stocks
              </Link>
            </p>
          )}
        </>
      )}
    </>
  );
}

/* ---------------- Planning mensuel anti-surbooking ---------------- */

export function HotelPlanning({ company }: { company: Company }) {
  const refs = useHotelRefs(company.id, ["hotel_bookings", "hotel_units"]);
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() + 1 });
  const units = (refs.data?.hotel_units ?? []).filter((u) => u.active !== false);
  const grid = planningGrid(
    units.map((u) => u.id),
    lite(refs.data?.hotel_bookings ?? []),
    ym.y,
    ym.m,
  );
  const shift = (delta: number) =>
    setYm(({ y, m }) => {
      const n = m + delta;
      return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n };
    });
  const t = iso(now);
  return (
    <>
      <PageHeader
        pole="Réservations & Séjours"
        title="Planning d'occupation"
        description="Chaque séjour s'affiche sur ses nuits. Une case rouge signale un surbooking ; la base de données refuse déjà tout nouveau chevauchement."
        actions={
          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="outline"
              aria-label="Mois précédent"
              onClick={() => shift(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="min-w-36 text-center text-sm font-medium capitalize">
              {monthLabel(ym.y, ym.m)}
            </span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Mois suivant"
              onClick={() => shift(1)}
            >
              <ChevronRight />
            </Button>
            <Button asChild className="ml-2">
              <Link to="/reservations">Nouvelle réservation</Link>
            </Button>
          </div>
        }
      />
      <Panel>
        {refs.isPending ? (
          <p role="status" className="p-4 text-sm">
            Chargement…
          </p>
        ) : !units.length ? (
          <p className="p-6 text-sm text-muted-foreground">
            Aucun hébergement ouvert.{" "}
            <Link to="/logements" className="underline">
              Créez vos hébergements
            </Link>
            .
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 min-w-44 bg-card p-2 text-left">Hébergement</th>
                  {grid.days.map((d) => (
                    <th
                      key={d}
                      className={`min-w-8 p-1 text-center font-normal ${d === t ? "bg-accent font-semibold" : ""}`}
                    >
                      <div>
                        {new Date(`${d}T00:00:00Z`).toLocaleDateString("fr-FR", {
                          weekday: "narrow",
                          timeZone: "UTC",
                        })}
                      </div>
                      <div>{Number(d.slice(8))}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {units.map((u) => (
                  <tr key={u.id} className="border-t">
                    <td className="sticky left-0 z-10 bg-card p-2">
                      <div className="font-medium">{String(u.name)}</div>
                      <div className="text-muted-foreground">
                        {String(u.code)} · {num(u.capacity)} pers.
                      </div>
                    </td>
                    {(grid.rows[u.id] ?? []).map((c, i) => (
                      <td
                        key={grid.days[i]}
                        title={
                          c.booking
                            ? `${String(c.booking.ref ?? "")} · ${c.booking.guest_name ?? ""} · ${day(c.booking.arrival)} → ${day(c.booking.departure)}`
                            : "Disponible"
                        }
                        className={`h-9 border-l p-0.5 text-center align-middle ${c.conflict ? "bg-destructive text-destructive-foreground" : c.booking ? (c.booking.status === "Option" ? "bg-warning-soft" : "bg-success-soft") : ""}`}
                      >
                        {c.conflict ? (
                          "⚠"
                        ) : c.arrival ? (
                          <span className="block truncate font-medium">
                            {String(c.booking?.guest_name ?? "").split(" ")[0]}
                          </span>
                        ) : c.booking ? (
                          "•"
                        ) : (
                          ""
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t font-medium">
                  <td className="sticky left-0 bg-card p-2">Occupation du jour</td>
                  {grid.occupiedPerDay.map((n, i) => (
                    <td key={grid.days[i]} className="border-l p-1 text-center">
                      {units.length ? `${Math.round((n / units.length) * 100)}` : "—"}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="p-3 text-xs text-muted-foreground">
              Vert : nuit réservée (prénom le jour d'arrivée) · Beige : option · Rouge : surbooking
              · Blanc : disponible · Dernière ligne : % d'hébergements occupés.
            </p>
          </div>
        )}
      </Panel>
    </>
  );
}

/* ---------------- Réglages de l'établissement ---------------- */

export function HotelSettingsPanel({ company }: { company: Company }) {
  const settings = useHotelSettings(company.id);
  const save = useServerFn(saveHotelSettings);
  const reprice = useServerFn(repriceUpcoming);
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const s = settings.data;
  if (!s)
    return (
      <Panel title="Établissement">
        <p className="p-4 text-sm" role="status">
          Chargement…
        </p>
      </Panel>
    );
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const n = (k: string) => Number(String(f.get(k) ?? "0").replace(",", ".")) || 0;
    const capRaw = String(f.get("tourist_tax_cap") ?? "").trim();
    const values: HotelSettings = {
      establishment_name: String(f.get("establishment_name") ?? ""),
      activity: String(f.get("activity") ?? ""),
      classification: String(f.get("classification")) as HotelSettings["classification"],
      tourist_tax_mode:
        f.get("tourist_tax_mode") === "par_personne" ? "par_personne" : "pourcentage",
      tourist_tax_rate: n("tourist_tax_rate") / 100,
      tourist_tax_flat: n("tourist_tax_flat"),
      tourist_tax_cap: capRaw === "" ? null : n("tourist_tax_cap"),
      tourist_tax_additional_rate: n("tourist_tax_additional_rate") / 100,
      checkin_time: String(f.get("checkin_time") ?? "16:00").slice(0, 5),
      checkout_time: String(f.get("checkout_time") ?? "10:00").slice(0, 5),
      default_deposit: n("default_deposit"),
      monthly_revenue_target: n("monthly_revenue_target"),
      linen_alert_threshold: Math.trunc(n("linen_alert_threshold")),
      breakfast_enabled: f.get("breakfast_enabled") === "on",
      house_rules: String(f.get("house_rules") ?? ""),
    };
    setBusy(true);
    setMsg("");
    try {
      await save({ data: { companyId: company.id, values } });
      const r = await reprice({ data: { companyId: company.id } });
      await qc.invalidateQueries({ queryKey: ["hotel-settings", company.id] });
      await qc.invalidateQueries({ queryKey: ["hotel", company.id] });
      await qc.invalidateQueries({ queryKey: ["hotel-refs", company.id] });
      setMsg(`Réglages enregistrés. ${r.count} séjour(s) à venir recalculé(s).`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Enregistrement impossible");
    } finally {
      setBusy(false);
    }
  }
  const field = (
    name: string,
    label: string,
    value: string | number | null,
    props: Record<string, unknown> = {},
    hint?: string,
  ) => (
    <div>
      <Label htmlFor={`hs-${name}`}>{label}</Label>
      <Input id={`hs-${name}`} name={name} defaultValue={value ?? ""} className="mt-1" {...props} />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  return (
    <Panel
      title="Établissement & taxe de séjour"
      subtitle="Nom affiché, horaires, caution, objectif et calcul de la taxe de séjour"
    >
      <form onSubmit={submit} className="grid gap-4 p-5 sm:grid-cols-2">
        {field("establishment_name", "Nom de l'établissement", s.establishment_name)}
        {field("activity", "Activité", s.activity)}
        <div>
          <Label htmlFor="hs-classification">Classement</Label>
          <select
            id="hs-classification"
            name="classification"
            defaultValue={s.classification}
            className="native-select mt-1 w-full"
          >
            {CLASSIFICATIONS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="hs-mode">Calcul de la taxe de séjour</Label>
          <select
            id="hs-mode"
            name="tourist_tax_mode"
            defaultValue={s.tourist_tax_mode}
            className="native-select mt-1 w-full"
          >
            <option value="pourcentage">Pourcentage du prix (hébergement non classé)</option>
            <option value="par_personne">Tarif fixe par personne et par nuit (classé)</option>
          </select>
        </div>
        {field(
          "tourist_tax_rate",
          "Taux si non classé (%)",
          Math.round(num(s.tourist_tax_rate) * 10000) / 100,
          { type: "number", step: "0.01", min: 0, max: 5 },
          "Entre 1 et 5 % selon la commune",
        )}
        {field(
          "tourist_tax_flat",
          "Tarif fixe si classé (€ / adulte / nuit)",
          num(s.tourist_tax_flat),
          { type: "number", step: "0.01", min: 0 },
        )}
        {field(
          "tourist_tax_cap",
          "Plafond par personne et par nuit (€)",
          s.tourist_tax_cap,
          { type: "number", step: "0.01", min: 0 },
          "Mode pourcentage : tarif plafond fixé par la commune (vide = sans plafond)",
        )}
        {field(
          "tourist_tax_additional_rate",
          "Taxe additionnelle (%)",
          Math.round(num(s.tourist_tax_additional_rate) * 10000) / 100,
          { type: "number", step: "1", min: 0, max: 300 },
          "Départementale (souvent 10 %), régionale le cas échéant",
        )}
        {field("checkin_time", "Arrivée à partir de", s.checkin_time, { type: "time" })}
        {field("checkout_time", "Départ avant", s.checkout_time, { type: "time" })}
        {field("default_deposit", "Caution par défaut (€)", num(s.default_deposit), {
          type: "number",
          step: "1",
          min: 0,
        })}
        {field(
          "monthly_revenue_target",
          "Objectif de CA mensuel (€)",
          num(s.monthly_revenue_target),
          { type: "number", step: "100", min: 0 },
        )}
        {field(
          "linen_alert_threshold",
          "Seuil d'alerte linge (parures)",
          num(s.linen_alert_threshold),
          { type: "number", step: "1", min: 0 },
        )}
        <label className="flex items-center gap-2 self-end text-sm">
          <input
            type="checkbox"
            name="breakfast_enabled"
            defaultChecked={s.breakfast_enabled}
            className="h-4 w-4"
          />{" "}
          Petit-déjeuner proposé
        </label>
        <div className="sm:col-span-2">
          <Label htmlFor="hs-rules">Règlement intérieur & consignes</Label>
          <Textarea
            id="hs-rules"
            name="house_rules"
            defaultValue={s.house_rules}
            rows={4}
            className="mt-1"
          />
        </div>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={busy}>
            {busy ? "Enregistrement…" : "Enregistrer"}
          </Button>
          {msg && (
            <span role="status" className="text-sm">
              {msg}
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}
