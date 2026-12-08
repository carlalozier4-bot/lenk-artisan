/** Pointage horodaté : règles pures (testables). L'heure vient toujours du serveur, jamais du salarié. */
export const PUNCH_KINDS = ["arrivee", "pause_debut", "pause_fin", "depart"] as const;
export type PunchKind = (typeof PUNCH_KINDS)[number];
export const PUNCH_LABELS: Record<PunchKind, string> = {
  arrivee: "Arrivée", pause_debut: "Début de pause", pause_fin: "Fin de pause", depart: "Départ",
};
export type Punch = { kind: PunchKind; at: string; projectId?: string | null };

export const TZ = "Europe/Paris";
/** Jour calendaire (AAAA-MM-JJ) d'un instant, à l'heure de Paris. */
export const parisDay = (iso: string | Date) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });
/** Heure (HH:MM) d'un instant, à l'heure de Paris. */
export const parisTime = (iso: string | Date) => new Date(iso).toLocaleTimeString("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/** Convertit une date et une heure saisies à Paris (AAAA-MM-JJ, HH:MM) en instant UTC. */
export function parisToUtc(day: string, time: string): Date {
  const [y, mo, d] = day.split("-").map(Number) as [number, number, number];
  const [h, mi] = time.split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offsetAt = (ms: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return Date.UTC(Number(p["year"]), Number(p["month"]) - 1, Number(p["day"]), Number(p["hour"]), Number(p["minute"])) - ms;
  };
  const first = guess - offsetAt(guess);
  return new Date(guess - offsetAt(first));
}

export type DayState = "absent" | "au_travail" | "en_pause" | "parti";
export function dayState(punches: Punch[]): DayState {
  const last = [...punches].sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  if (!last) return "absent";
  return last.kind === "depart" ? "parti" : last.kind === "pause_debut" ? "en_pause" : "au_travail";
}

/** Actions possibles : arrivée, puis pause(s) facultative(s), puis départ. Une fois parti, la journée est close. */
export function allowedKinds(punches: Punch[]): PunchKind[] {
  switch (dayState(punches)) {
    case "absent": return ["arrivee"];
    case "au_travail": return ["pause_debut", "depart"];
    case "en_pause": return ["pause_fin"];
    case "parti": return [];
  }
}

export function punchError(punches: Punch[], kind: PunchKind): string | null {
  if (allowedKinds(punches).includes(kind)) return null;
  const state = dayState(punches);
  if (state === "parti") return "Votre journée est déjà terminée.";
  if (state === "absent") return "Commencez par pointer votre arrivée.";
  if (state === "en_pause") return "Vous êtes en pause : pointez d'abord la fin de pause.";
  return "Ce pointage n'est pas possible maintenant.";
}

/** Minutes travaillées nettes (pause déduite). Sans départ, la journée est « en cours » et compte jusqu'à `now`. */
export function workedMinutes(punches: Punch[], now: Date): { minutes: number; complete: boolean; pauseMinutes: number } {
  const sorted = [...punches].sort((a, b) => a.at.localeCompare(b.at));
  let work = 0, pause = 0, workStart: number | null = null, pauseStart: number | null = null, complete = false;
  for (const p of sorted) {
    const t = Date.parse(p.at);
    if (p.kind === "arrivee") workStart = t;
    else if (p.kind === "pause_debut" && workStart !== null) { work += t - workStart; workStart = null; pauseStart = t; }
    else if (p.kind === "pause_fin" && pauseStart !== null) { pause += t - pauseStart; pauseStart = null; workStart = t; }
    else if (p.kind === "depart") {
      if (workStart !== null) work += t - workStart;
      if (pauseStart !== null) pause += t - pauseStart;
      workStart = null; pauseStart = null; complete = true;
    }
  }
  if (workStart !== null) work += now.getTime() - workStart;
  if (pauseStart !== null) pause += now.getTime() - pauseStart;
  return { minutes: Math.max(0, Math.round(work / 60_000)), complete, pauseMinutes: Math.max(0, Math.round(pause / 60_000)) };
}

export const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;

/** Anomalies à contrôler par le dirigeant sur une journée passée. */
export function dayAnomalies(punches: Punch[]): string[] {
  const out: string[] = [];
  const state = dayState(punches);
  if (state !== "parti" && punches.length) out.push("Départ non pointé");
  if (state === "parti") {
    const { minutes, pauseMinutes } = workedMinutes(punches, new Date());
    if (minutes > 600) out.push("Plus de 10 h travaillées");
    if (minutes > 360 && pauseMinutes === 0) out.push("Aucune pause pointée");
  }
  return out;
}

/** Vérifie qu'une journée complète de pointages respecte l'enchaînement (utile pour un pointage ajouté après coup). */
export function sequenceError(punches: Punch[]): string | null {
  const sorted = [...punches].sort((a, b) => a.at.localeCompare(b.at));
  for (let i = 0; i < sorted.length; i++) {
    const before = sorted.slice(0, i);
    if (!allowedKinds(before).includes(sorted[i]!.kind)) return `Ce pointage ne s'enchaîne pas avec les autres de la journée (${PUNCH_LABELS[sorted[i]!.kind]} impossible à cette heure).`;
  }
  return null;
}

/** Fenêtre acceptée pour un pointage fait hors réseau : jamais dans le futur (2 min de tolérance d'horloge), 36 h de retard au plus. */
export const OFFLINE_MAX_AGE_MS = 36 * 3_600_000;
export function offlineTimeError(at: Date, received: Date): string | null {
  if (Number.isNaN(at.getTime())) return "Heure du pointage invalide.";
  if (at.getTime() > received.getTime() + 120_000) return "L'heure du téléphone est en avance : corrigez-la puis recommencez.";
  if (received.getTime() - at.getTime() > OFFLINE_MAX_AGE_MS) return "Pointage trop ancien pour être envoyé (plus de 36 h) : prévenez votre responsable, il l'ajoutera.";
  return null;
}
