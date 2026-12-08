import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin } from "./team.server";
import { TERMS_SOURCES, TERMS_VERSION } from "./terms";

/** L'utilisateur connecté a-t-il accepté la version en vigueur des CGU ? */
export const getTermsStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const svc = await admin();
    const r = await svc.from("terms_acceptances").select("accepted_at").eq("user_id", context.userId).eq("version", TERMS_VERSION).maybeSingle();
    return { accepted: !!r.data, version: TERMS_VERSION };
  });

/**
 * Enregistre l'acceptation des CGU. La date est posée par le serveur, jamais par le navigateur,
 * et l'enregistrement ne peut plus être modifié ni supprimé (déclencheur en base).
 */
export const acceptTerms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ version: z.literal(TERMS_VERSION), source: z.enum(TERMS_SOURCES) }).parse(v))
  .handler(async ({ data, context }) => {
    const svc = await admin();
    const r = await svc.from("terms_acceptances").upsert(
      { user_id: context.userId, version: data.version, source: data.source, ip: getRequestIP({ xForwardedFor: true }) ?? null, user_agent: (getRequestHeader("user-agent") ?? "").slice(0, 300) || null },
      { onConflict: "user_id,version", ignoreDuplicates: true },
    );
    if (r.error) throw new Error("Acceptation non enregistrée, réessayez.");
    return { ok: true };
  });
