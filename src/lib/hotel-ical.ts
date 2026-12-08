/**
 * LENK OS Hôtellerie : lecture et écriture des calendriers iCal (RFC 5545) échangés avec Airbnb, Booking.com,
 * Abritel / VRBO, Gîtes de France… Fonctions pures, testées.
 *
 * iCal ne transmet que des dates bloquées (souvent juste « Reserved ») : ni prix, ni voyageur, ni commission.
 * Les séjours importés sont donc créés « à compléter ».
 */

export type IcsEvent = {
  uid: string;
  start: string;
  end: string;
  summary: string;
  status: string;
  description: string;
};

/** Déplie les lignes continuées (RFC 5545 §3.1) et normalise les fins de ligne. */
function unfold(text: string): string[] {
  return text
    .replace(/\r\n|\r/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

const unescape = (v: string) =>
  v
    .replace(/\\n/gi, "\n")
    .replace(/\\([,;\\])/g, "$1")
    .trim();

/** Date d'un champ DTSTART / DTEND, ramenée au jour (AAAA-MM-JJ). Les nuitées se comptent en jours. */
function toDay(value: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const nextDay = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Lit les événements d'un calendrier. Un événement sans date valide est ignoré. */
export function parseIcs(text: string): IcsEvent[] {
  if (!/BEGIN:VCALENDAR/i.test(text))
    throw new Error("Ce lien ne renvoie pas un calendrier iCal (.ics).");
  const out: IcsEvent[] = [];
  let cur: Record<string, string> | null = null;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT/i.test(line)) cur = {};
    else if (/^END:VEVENT/i.test(line)) {
      if (cur) {
        const start = toDay(cur["DTSTART"] ?? "");
        let end = toDay(cur["DTEND"] ?? "");
        if (start && (!end || end <= start)) end = nextDay(start); // événement d'un jour ou sans fin
        if (start && end)
          out.push({
            uid: (cur["UID"] ?? "").trim() || `${start}_${end}_${(cur["SUMMARY"] ?? "").trim()}`,
            start,
            end,
            summary: unescape(cur["SUMMARY"] ?? ""),
            status: (cur["STATUS"] ?? "").trim().toUpperCase(),
            description: unescape(cur["DESCRIPTION"] ?? ""),
          });
      }
      cur = null;
    } else if (cur) {
      const i = line.indexOf(":");
      if (i > 0) {
        const name = line.slice(0, i).split(";")[0]!.toUpperCase();
        if (!(name in cur)) cur[name] = line.slice(i + 1);
      }
    }
  }
  return out;
}

/**
 * Dates bloquées à la main sur la plateforme (« Not available », « CLOSED »…) : ignorées par défaut, car elles
 * reprennent souvent des dates déjà bloquées par un autre calendrier (risque de boucle). Une réservation réelle
 * s'appelle « Reserved », « Réservé », « Booking », ou porte le nom du voyageur.
 */
export function isBlockedOnly(e: IcsEvent): boolean {
  return /not available|unavailable|indisponible|closed|blocked|bloqu|ferm[ée]/i.test(e.summary);
}

export type ImportedBooking = {
  id: string;
  external_uid: string;
  arrival: string;
  departure: string;
  status: string;
  needs_completion: boolean;
};

export type SyncPlan = {
  create: IcsEvent[];
  move: { id: string; event: IcsEvent }[];
  cancel: string[];
  skipped: number;
};

/**
 * Compare le calendrier de la plateforme avec les séjours déjà importés depuis ce lien.
 * - nouvel événement → séjour à créer ;
 * - dates changées → séjour à déplacer ;
 * - événement disparu (annulé sur la plateforme) → séjour à venir annulé ; le passé n'est jamais touché.
 * Les événements terminés avant aujourd'hui ne sont pas importés.
 */
export function planSync(
  events: readonly IcsEvent[],
  existing: readonly ImportedBooking[],
  today: string,
  importBlocked: boolean,
): SyncPlan {
  const wanted = events.filter(
    (e) => e.status !== "CANCELLED" && e.end > today && (importBlocked || !isBlockedOnly(e)),
  );
  const byUid = new Map(existing.map((b) => [b.external_uid, b]));
  const seen = new Set<string>();
  const plan: SyncPlan = {
    create: [],
    move: [],
    cancel: [],
    skipped: events.length - wanted.length,
  };
  for (const e of wanted) {
    if (seen.has(e.uid)) continue;
    seen.add(e.uid);
    const b = byUid.get(e.uid);
    if (!b) plan.create.push(e);
    else if (b.status !== "Annulée" && (b.arrival !== e.start || b.departure !== e.end))
      plan.move.push({ id: b.id, event: e });
  }
  for (const b of existing)
    if (
      !seen.has(b.external_uid) &&
      b.departure > today &&
      b.arrival >= today &&
      !["Annulée", "Terminée", "No-show"].includes(b.status)
    )
      plan.cancel.push(b.id);
  return plan;
}

/** Libellé du séjour importé, selon le canal et ce que la plateforme transmet. */
export function importedGuestName(e: IcsEvent, channelName: string): string {
  const s = e.summary.trim();
  const generic =
    !s ||
    /^(reserved|réservé|reservation|réservation|booking|airbnb.*|booked|not available.*|closed.*)$/i.test(
      s,
    );
  return `${generic ? `Réservation ${channelName || "plateforme"}` : s.slice(0, 80)} (à compléter)`;
}

/* ---------------- Export : le calendrier d'un hébergement, pour les plateformes ---------------- */

const icsEscape = (v: string) =>
  v
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/([,;])/g, "\\$1");
const fold = (line: string) => {
  const parts: string[] = [];
  for (let i = 0; i < line.length; i += 73) parts.push((i ? " " : "") + line.slice(i, i + 73));
  return parts.join("\r\n");
};

/**
 * Calendrier d'export : une journée entière bloquée par nuit réservée (DTEND exclusif = jour du départ).
 * Aucun nom ni montant n'est publié : seulement « Réservé — LENK OS ».
 */
export function unitIcs(
  unitName: string,
  bookings: readonly { id: string; arrival: string; departure: string; status: string }[],
  stamp: string,
): string {
  const d = (iso: string) => iso.replaceAll("-", "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LENK OS//Hotellerie//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(`${unitName} — LENK OS`)}`,
  ];
  for (const b of bookings) {
    if (["Annulée", "No-show"].includes(b.status)) continue;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${b.id}@lenk-auto`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(b.arrival)}`,
      `DTEND;VALUE=DATE:${d(b.departure)}`,
      "SUMMARY:Réservé — LENK OS",
      "TRANSP:OPAQUE",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Les flux exportés par LENK OS lui-même ne doivent jamais être réimportés (boucle). */
export const isOwnFeed = (e: IcsEvent) =>
  e.uid.endsWith("@lenk-auto") || /LENK OS/.test(e.summary);

/**
 * Adresse acceptée pour un calendrier externe : https uniquement, pas d'adresse locale ou privée (protection du serveur).
 */
export function safeCalendarUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim().replace(/^webcal:\/\//i, "https://"));
  } catch {
    throw new Error("Lien de calendrier invalide.");
  }
  if (u.protocol !== "https:") throw new Error("Le lien du calendrier doit commencer par https://");
  const h = u.hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ||
    h.includes(":") ||
    !h.includes(".")
  )
    throw new Error("Adresse de calendrier non autorisée.");
  return u;
}
