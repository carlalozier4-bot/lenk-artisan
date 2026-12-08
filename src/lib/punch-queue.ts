import { allowedKinds, dayState, parisDay, type Punch, type PunchKind } from "./punch";

/** File d'attente des pointages faits sans réseau : stockée sur le téléphone, propre à chaque compte. */
export type QueuedPunch = { id: string; kind: PunchKind; projectId: string | null; at: string };
export type RejectedPunch = QueuedPunch & { reason: string };

const qKey = (userId: string) => `lenk-punch-queue:${userId}`;
const rKey = (userId: string) => `lenk-punch-rejected:${userId}`;

function read<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? (v as T[]) : [];
  } catch { return []; }
}
function write(key: string, v: unknown[]) { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch { /* stockage indisponible */ } }

export const loadQueue = (userId: string) => read<QueuedPunch>(qKey(userId)).filter((p) => p && typeof p.id === "string" && typeof p.at === "string");
export const saveQueue = (userId: string, q: QueuedPunch[]) => write(qKey(userId), q);
export const loadRejected = (userId: string) => read<RejectedPunch>(rKey(userId));
export const saveRejected = (userId: string, r: RejectedPunch[]) => write(rKey(userId), r);

/** Erreur réseau (pas de connexion, serveur injoignable) : on garde le pointage et on réessaiera. */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return err instanceof TypeError || /failed to fetch|network|load failed|fetch failed|timeout|aborted|502|503|504/i.test(msg);
}

/** Pointages du jour : ceux du serveur, puis ceux encore en attente d'envoi (même jour parisien). */
export function withPending(serverPunches: Punch[], queue: QueuedPunch[], day: string): Punch[] {
  const pending = queue.filter((q) => parisDay(q.at) === day).map((q) => ({ kind: q.kind, at: q.at, projectId: q.projectId }));
  return [...serverPunches, ...pending].sort((a, b) => a.at.localeCompare(b.at));
}
export const pendingState = (serverPunches: Punch[], queue: QueuedPunch[], day: string) => {
  const all = withPending(serverPunches, queue, day);
  return { state: dayState(all), allowed: allowedKinds(all) };
};
