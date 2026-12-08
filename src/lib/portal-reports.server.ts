import type { SupabaseClient } from "@supabase/supabase-js";

export type PortalReport = { id: string; date: string; text: string };

/** Comptes rendus validés (et seulement ceux-là) visibles par le client, sauf si l'option VIP du chantier n'est pas réglée. */
export async function attachReports<T extends { project: { id: string }; vip?: { locked: boolean } }>(db: SupabaseClient, items: T[]): Promise<Array<T & { reports: PortalReport[] }>> {
  const ids = [...new Set(items.filter((i) => !i.vip?.locked).map((i) => i.project.id))];
  const by = new Map<string, PortalReport[]>();
  if (ids.length) {
    const r = await db.from("daily_reports").select("id,project_id,report_date,text").in("project_id", ids).eq("status", "approved").order("report_date", { ascending: false }).limit(200);
    for (const row of (r.data ?? []) as Array<{ id: string; project_id: string; report_date: string; text: string }>) {
      const list = by.get(row.project_id) ?? [];
      if (list.length < 30) list.push({ id: row.id, date: row.report_date, text: row.text });
      by.set(row.project_id, list);
    }
  }
  return items.map((i) => ({ ...i, reports: i.vip?.locked ? [] : by.get(i.project.id) ?? [] }));
}
