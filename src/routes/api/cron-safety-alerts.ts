import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";
import { safetyAlertsDue, type SafetyItem } from "@/lib/employee-safety";

/** Chaque matin : crée les alertes VGP / habilitation / visite médicale / documents qui arrivent à échéance. L'e-mail récapitulatif part ensuite avec les autres alertes. */
async function run(request: Request) {
  const denied = await authenticateCronRequest(request);
  if (denied) return denied;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db = supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { raiseAlert } = await import("@/lib/owner-alerts.server");
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
  const [emp, items, docs] = await Promise.all([
    db.from("employees").select("id,company_id,name,next_medical_visit,employment_status").limit(5000),
    db.from("employee_safety_items").select("*").limit(10000),
    db.from("employee_documents").select("id,company_id,employee_id,title,valid_until").not("valid_until", "is", null).limit(10000),
  ]);
  if (emp.error || items.error || docs.error) return new Response("Erreur lecture", { status: 500 });
  type E = { id: string; company_id: string; name: string; next_medical_visit?: unknown; employment_status?: unknown };
  const employees = (emp.data ?? []) as E[];
  const companies = [...new Set(employees.map((e) => e.company_id))];
  let raised = 0;
  for (const cid of companies) {
    const list = safetyAlertsDue(
      employees.filter((e) => e.company_id === cid),
      ((items.data ?? []) as (SafetyItem & { company_id: string })[]).filter((i) => i.company_id === cid),
      ((docs.data ?? []) as { id: string; company_id: string; employee_id: string; title: string; valid_until: string | null }[]).filter((d) => d.company_id === cid),
      today,
    );
    for (const a of list) { await raiseAlert(db, { companyId: cid, kind: a.kind, refId: a.refId, level: a.level, title: a.title, message: a.message }); raised++; }
  }
  return Response.json({ companies: companies.length, evaluated: raised });
}

export const Route = createFileRoute("/api/cron-safety-alerts")({ server: { handlers: { GET: ({ request }) => run(request), POST: ({ request }) => run(request) } } });
