import { parisDay, parisToUtc, type Punch, type PunchKind } from "./punch";

export type Row = { id: string; employee_id: string | null; worker_id?: string | null; project_id: string | null; kind: PunchKind; punched_at: string; last_sign_in_at: string | null; source: string; note: string };
export const toPunch = (r: Row): Punch => ({ kind: r.kind, at: r.punched_at, projectId: r.project_id });
export const COLS = "id,employee_id,worker_id,project_id,kind,punched_at,last_sign_in_at,source,note";

export const addDay = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Bornes UTC d'un jour calendaire parisien. */
export const dayBounds = (day: string) => ({ from: parisToUtc(day, "00:00").toISOString(), to: parisToUtc(addDay(day, 1), "00:00").toISOString() });
export const groupByDay = <T extends { punched_at: string }>(rows: T[]) => {
  const out = new Map<string, T[]>();
  for (const r of rows) { const d = parisDay(r.punched_at); out.set(d, [...(out.get(d) ?? []), r]); }
  return out;
};

