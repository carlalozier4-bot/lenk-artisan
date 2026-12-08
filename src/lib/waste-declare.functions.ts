import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { WASTE_FLUXES } from "./waste";
import { myMembership } from "./team.server";

const input = z.object({
  projectId: z.string().uuid(),
  kind: z.enum(["flux", "dangereux"]),
  nature: z.string().trim().min(1).max(160),
  ced: z.string().trim().max(20).default(""),
  quantity: z.number().positive().max(100000),
  unit: z.enum(["kg", "tonne"]),
  center: z.string().trim().max(160).default(""),
  bordereau: z.string().trim().max(60).default(""),
});

/** Déclaration d'une évacuation par un salarié ou un sous-traitant : alimente le registre interne de l'entreprise (jamais visible du client). */
export const declareWaste = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data, context }) => {
    const m = await myMembership(context.userId, "site_logs");
    if (!m) throw new Error("Droit de déclaration non accordé.");
    if (!m.employee && !m.worker) throw new Error("Votre fiche n'est pas liée : prévenez votre responsable.");
    if (m.worker && !m.worker.projectIds.includes(data.projectId)) throw new Error("Ce chantier ne fait pas partie de vos chantiers.");
    const project = await m.svc.from("projects").select("id").eq("id", data.projectId).eq("company_id", m.companyId).maybeSingle();
    if (!project.data) throw new Error("Chantier introuvable.");
    const nature = data.kind === "flux" && !(WASTE_FLUXES as readonly string[]).includes(data.nature) ? "Autre non dangereux" : data.nature;
    const by = m.employee ? { kind: "salarié", name: m.employee.name } : { kind: "sous-traitant", name: m.worker?.name ?? "" };
    const r = await m.svc.from("waste_bsdd").insert({
      company_id: m.companyId, project_id: data.projectId, name: nature, category: data.kind, quantity: data.quantity,
      status: data.kind === "dangereux" ? "Visa en attente" : "Évacué",
      notes: `Déclaré par ${by.name} (${by.kind})`,
      details: { unit: data.unit, center: data.center, bordereau: data.bordereau, ced: data.kind === "dangereux" ? data.ced : "", declared_by: by.name, declared_kind: by.kind },
    }).select("id").single();
    if (r.error) throw new Error("Déclaration non enregistrée, réessayez.");
    return { ok: true };
  });
