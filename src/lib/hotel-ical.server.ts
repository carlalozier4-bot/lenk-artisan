import { bookingRef } from "./hotel-pricing";
import {
  importedGuestName,
  isOwnFeed,
  parseIcs,
  planSync,
  safeCalendarUrl,
  type IcsEvent,
  type ImportedBooking,
} from "./hotel-ical";
import type { HotelDb } from "./hotel-persist";

/** Taille maximale d'un calendrier importé (les calendriers réels font quelques dizaines de Ko). */
const MAX_BYTES = 2_000_000;

/** Télécharge un calendrier externe : https public uniquement, redirections vérifiées une à une, délai et taille bornés. */
export async function fetchCalendar(raw: string): Promise<string> {
  let url = safeCalendarUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15_000);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          Accept: "text/calendar, text/plain;q=0.8",
          "User-Agent": "LENK-OS-Hotellerie/1.0 (synchronisation iCal)",
        },
      });
    } catch (e) {
      throw new Error(
        ctrl.signal.aborted
          ? "La plateforme n'a pas répondu à temps."
          : `Calendrier injoignable (${e instanceof Error ? e.message : "réseau"}).`,
      );
    } finally {
      clearTimeout(timer);
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new Error("Redirection sans adresse.");
      url = safeCalendarUrl(new URL(next, url).toString());
      continue;
    }
    if (res.status === 404 || res.status === 410)
      throw new Error("Lien introuvable : il a peut-être été régénéré sur la plateforme.");
    if (!res.ok) throw new Error(`La plateforme a répondu ${res.status}.`);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) throw new Error("Calendrier trop volumineux.");
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error("Calendrier trop volumineux.");
    return text;
  }
  throw new Error("Trop de redirections.");
}

type Link = {
  id: string;
  company_id: string;
  unit_id: string;
  channel_id: string | null;
  url: string;
  import_blocked: boolean;
};
export type LinkResult = {
  linkId: string;
  status: "OK" | "Conflits" | "Erreur";
  created: number;
  moved: number;
  cancelled: number;
  conflicts: string[];
  message: string;
};

const frDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });

/** Synchronise un lien : crée, déplace ou annule les séjours importés, puis enregistre le résultat sur le lien. */
export async function syncLink(
  db: HotelDb,
  link: Link,
  today = new Date().toISOString().slice(0, 10),
): Promise<LinkResult> {
  const out: LinkResult = {
    linkId: link.id,
    status: "OK",
    created: 0,
    moved: 0,
    cancelled: 0,
    conflicts: [],
    message: "",
  };
  let events: IcsEvent[] = [];
  try {
    events = parseIcs(await fetchCalendar(link.url)).filter((e) => !isOwnFeed(e));
    const [{ data: channel }, { data: existingRows, error: exErr }] = await Promise.all([
      link.channel_id
        ? db.from("hotel_channels").select("name").eq("id", link.channel_id).maybeSingle()
        : Promise.resolve({ data: null }),
      db
        .from("hotel_bookings")
        .select("id,external_uid,arrival,departure,status,needs_completion")
        .eq("company_id", link.company_id)
        .eq("source_link_id", link.id),
    ]);
    if (exErr) throw new Error(exErr.message);
    const channelName = String((channel as { name?: string } | null)?.name ?? "plateforme");
    const plan = planSync(
      events,
      (existingRows ?? []) as ImportedBooking[],
      today,
      link.import_blocked,
    );

    for (const e of plan.create) {
      const { data: refs } = await db
        .from("hotel_bookings")
        .select("ref")
        .eq("company_id", link.company_id)
        .like("ref", `RES-${e.start.replaceAll("-", "")}-%`);
      const reservationUrl =
        /https:\/\/\S*(airbnb|booking|abritel|vrbo|homeaway)\S*/i.exec(e.description)?.[0] ?? "";
      const ins = await db.from("hotel_bookings").insert({
        company_id: link.company_id,
        ref: bookingRef(
          e.start,
          ((refs ?? []) as { ref: string }[]).map((r) => r.ref),
        ),
        unit_id: link.unit_id,
        channel_id: link.channel_id,
        guest_name: importedGuestName(e, channelName),
        arrival: e.start,
        departure: e.end,
        adults: 1,
        children: 0,
        status: "Confirmée",
        payment_status: "En attente",
        external_uid: e.uid,
        source_link_id: link.id,
        needs_completion: true,
        notes: `Importée depuis ${channelName} le ${frDay(today)}. Complétez le nombre de voyageurs et le prix : le total, la taxe de séjour et la commission se recalculent à l'enregistrement.${reservationUrl ? `\nRéservation : ${reservationUrl}` : ""}`,
      });
      if (ins.error) {
        if (ins.error.code === "23P01") out.conflicts.push(`${frDay(e.start)} → ${frDay(e.end)}`);
        else throw new Error(ins.error.message);
      } else out.created++;
    }
    for (const m of plan.move) {
      const up = await db
        .from("hotel_bookings")
        .update({ arrival: m.event.start, departure: m.event.end })
        .eq("company_id", link.company_id)
        .eq("id", m.id);
      if (up.error) {
        if (up.error.code === "23P01")
          out.conflicts.push(`${frDay(m.event.start)} → ${frDay(m.event.end)} (dates modifiées)`);
        else throw new Error(up.error.message);
      } else out.moved++;
    }
    for (const id of plan.cancel) {
      const up = await db
        .from("hotel_bookings")
        .update({
          status: "Annulée",
          notes: `Annulée sur ${channelName} (disparue du calendrier le ${frDay(today)}).`,
        })
        .eq("company_id", link.company_id)
        .eq("id", id);
      if (up.error) throw new Error(up.error.message);
      out.cancelled++;
    }
    if (out.conflicts.length) out.status = "Conflits";
    out.message = [
      `${out.created} nouvelle(s), ${out.moved} modifiée(s), ${out.cancelled} annulée(s)`,
      out.conflicts.length
        ? `Chevauchement avec un séjour déjà saisi : ${out.conflicts.join(", ")}. Vérifiez qu'il ne s'agit pas d'un doublon.`
        : "",
    ]
      .filter(Boolean)
      .join(". ");
  } catch (e) {
    out.status = "Erreur";
    out.message = e instanceof Error ? e.message : "Synchronisation impossible.";
  }
  await db
    .from("hotel_calendar_links")
    .update({
      last_synced_at: new Date().toISOString(),
      last_status: out.status,
      last_message: out.message.slice(0, 1000),
      events_count: events.length,
    })
    .eq("id", link.id);
  return out;
}

/** Synchronise tous les liens actifs d'un établissement (ou de tous, pour la tâche planifiée). */
export async function syncLinks(db: HotelDb, companyId?: string): Promise<LinkResult[]> {
  let q = db
    .from("hotel_calendar_links")
    .select("id,company_id,unit_id,channel_id,url,import_blocked")
    .eq("active", true)
    .limit(1000);
  if (companyId) q = q.eq("company_id", companyId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const results: LinkResult[] = [];
  for (const l of (data ?? []) as Link[]) results.push(await syncLink(db, l));
  return results;
}
