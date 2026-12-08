/** Export du planning au format iCalendar (.ics) : s'importe dans Google Agenda, Apple Calendrier ou Outlook sans connexion à un service. */
export type IcsProject = { id: string; code: string; name: string; address: string; start: string | null; end: string | null; status: string; who: string };

const esc = (v: string) => v.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const compact = (d: string) => d.replace(/-/g, "");
const addDay = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** Pliage des lignes à 75 caractères, comme l'exige la norme. */
const fold = (line: string) => { const out: string[] = []; let rest = line; while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = ` ${rest.slice(74)}`; } out.push(rest); return out.join("\r\n"); };

export function planningIcs(projects: IcsProject[], company: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events = projects.filter((p) => p.start && p.end && p.end >= p.start && p.status !== "Annulé").flatMap((p) => [
    "BEGIN:VEVENT", `UID:${p.id}@lenk-os`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(p.start as string)}`, `DTEND;VALUE=DATE:${compact(addDay(p.end as string))}`,
    `SUMMARY:${esc(`${p.name}${p.who ? ` (${p.who})` : ""}`)}`, ...(p.address ? [`LOCATION:${esc(p.address)}`] : []), `DESCRIPTION:${esc(`${p.code} - ${p.status}`)}`, "END:VEVENT",
  ]);
  return [...["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LENK OS//Planning//FR", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(`Chantiers - ${company}`)}`], ...events, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
