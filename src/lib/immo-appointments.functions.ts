import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { portalTokenSchema } from "./client-portal";
import type { ImmoDb } from "./immo-persist";

const input = z.object({
  token: portalTokenSchema,
  action: z.enum(["read", "confirm", "decline"]).default("read"),
});

/** Page publique /rdv : le client lit son rendez-vous, le confirme ou l'annule (lien secret propre à ce rendez-vous). */
export const answerAppointment = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => input.parse(v))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = supabaseAdmin as unknown as ImmoDb;
    const found = await s
      .from("immo_appointments")
      .select("id,company_id,starts_at,kind,place,status")
      .eq("confirm_token", data.token)
      .maybeSingle();
    const a = found.data;
    if (!a) throw new Error("Lien invalide. Contactez votre agence.");
    let status = String(a["status"]);
    if (data.action !== "read" && !["Réalisé"].includes(status)) {
      status = data.action === "confirm" ? "Confirmé" : "Annulé";
      const up = await s
        .from("immo_appointments")
        .update({ status, confirmed_at: new Date().toISOString() })
        .eq("id", a["id"]);
      if (up.error) throw new Error("Enregistrement impossible, réessayez.");
    }
    const co = await s
      .from("companies")
      .select("name,phone,email")
      .eq("id", a["company_id"])
      .single();
    return {
      agency: String(co.data?.["name"] ?? ""),
      phone: String(co.data?.["phone"] ?? ""),
      kind: String(a["kind"]),
      place: String(a["place"] ?? ""),
      startsAt: String(a["starts_at"]),
      status,
    };
  });
