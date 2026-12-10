import { createFileRoute } from "@tanstack/react-router";

/**
 * API publique de la boutique (remplace doGet / doPost du script « Reservations ») :
 *   GET  /api/boutique?b=<identifiant>          → produits en vente et stock restant
 *   POST /api/boutique?b=<identifiant>  (JSON)  → précommande, liste d'attente (type "attente") ou demande de devis (type "devis")
 * Les contrôles (stock, e-mail, quantité, anti-robots, abus) sont faits dans la base (art_public_submit).
 * L'artisane reçoit un e-mail à chaque envoi accepté.
 */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
/** Compatibilité avec le site (ancien script Apps Script) : « stock » = { clé du produit : nombre restant }. */
const stockMap = (produits: unknown) =>
  Array.isArray(produits)
    ? Object.fromEntries(
        (produits as { cle: string; stock: number }[]).map((x) => [x.cle, Number(x.stock ?? 0)]),
      )
    : undefined;
const slugOf = (request: Request) =>
  (new URL(request.url).searchParams.get("b") ?? "").trim().toLowerCase();

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient;
}

/** Le paiement en ligne est-il prêt (compte Stripe connecté et actif) pour cette boutique ? */
async function paiementPret(s: import("@supabase/supabase-js").SupabaseClient, slug: string) {
  const { data } = await s
    .from("art_settings")
    .select("company_id")
    .eq("public_slug", slug)
    .eq("public_enabled", true)
    .maybeSingle();
  const companyId = (data as { company_id?: string } | null)?.company_id;
  if (!companyId) return false;
  const { stripeReady } = await import("@/lib/artisan-stripe.server");
  return !!(await stripeReady(s as never, companyId));
}

async function get(request: Request) {
  const slug = slugOf(request);
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return json({ ok: false, raison: "boutique" }, 404);
  const s = await db();
  const { data, error } = await s.rpc("art_public_catalog", { p_slug: slug });
  if (error) return json({ ok: false, raison: "erreur" }, 500);
  return data
    ? json({
        ...(data as Record<string, unknown>),
        stock: stockMap((data as { produits?: unknown }).produits),
        paiement_en_ligne: await paiementPret(s, slug),
      })
    : json({ ok: false, raison: "boutique" }, 404);
}

async function post(request: Request) {
  const slug = slugOf(request);
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return json({ ok: false, raison: "boutique" }, 404);
  const raw = await request.text();
  if (raw.length > 8000) return json({ ok: false, raison: "trop" }, 413);
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(raw || "{}") as Record<string, unknown>;
  } catch {
    return json({ ok: false, raison: "erreur" }, 400);
  }
  if (typeof p !== "object" || p === null || Array.isArray(p))
    return json({ ok: false, raison: "erreur" }, 400);
  const s = await db();
  if (p["type"] === "retractation") {
    const { data: w, error: we } = await s.rpc("art_public_withdraw", { p_slug: slug, p });
    if (we) return json({ ok: false, raison: "erreur" }, 500);
    const wr = w as { ok: boolean; id?: string };
    if (wr.ok && wr.id) {
      try {
        const { notifyArtWithdrawal } = await import("@/lib/artisan-mail.server");
        await notifyArtWithdrawal(s as never, wr.id);
      } catch (e) {
        console.error("[boutique] accusé de rétractation non envoyé", e);
      }
    }
    return json(w, wr.ok ? 200 : 409);
  }
  // Une précommande se paie tout de suite : sans paiement en ligne prêt, on n'enregistre rien.
  const estPrecommande = p["type"] !== "devis" && p["type"] !== "attente";
  if (estPrecommande && !(await paiementPret(s, slug)))
    return json({ ok: false, raison: "paiement" }, 409);
  const { data, error } = await s.rpc("art_public_submit", { p_slug: slug, p });
  if (error) return json({ ok: false, raison: "erreur" }, 500);
  const res = data as { ok: boolean; id?: string; type?: string };
  if (res.ok && res.id) {
    try {
      const table = res.type === "devis" ? "art_quote_requests" : "art_reservations";
      const row = await s.from(table).select("company_id,product_id").eq("id", res.id).single();
      const r = row.data as { company_id: string; product_id?: string | null } | null;
      if (r) {
        const prod = r.product_id
          ? await s.from("art_products").select("name").eq("id", r.product_id).maybeSingle()
          : null;
        const { notifyArtSubmission } = await import("@/lib/artisan-mail.server");
        await notifyArtSubmission(
          s as never,
          r.company_id,
          res.type ?? "",
          p,
          String((prod?.data as { name?: string } | null)?.name ?? ""),
        );
      }
    } catch {
      /* l'enregistrement est fait ; seul l'e-mail d'alerte a échoué */
    }
  }
  let paiement: string | null = null;
  if (res.ok && res.id && res.type === "Précommande") {
    try {
      const row = await s.from("art_reservations").select("company_id").eq("id", res.id).single();
      const companyId = (row.data as { company_id?: string } | null)?.company_id;
      if (companyId) {
        const { reservationCheckout } = await import("@/lib/artisan-stripe.server");
        // Retour sur le site d'où vient la cliente (ex. son site vitrine), sinon sur le formulaire LENK.
        const self = new URL(request.url).origin;
        const from = request.headers.get("origin") ?? "";
        const site = /^https:\/\/[a-z0-9.-]+$/i.test(from) && from !== self ? from : undefined;
        paiement = await reservationCheckout(s as never, companyId, res.id, self, slug, site);
      }
    } catch (e) {
      console.error("[boutique] paiement Stripe indisponible", e);
    }
  }
  const out = res as Record<string, unknown>;
  return json(
    {
      ...out,
      ...("stock" in out ? { stock: stockMap(out["stock"]) } : {}),
      ...(paiement ? { paiement } : {}),
    },
    res.ok ? 200 : 409,
  );
}

export const Route = createFileRoute("/api/boutique")({
  server: {
    handlers: {
      GET: ({ request }) => get(request),
      POST: ({ request }) => post(request),
      OPTIONS: () => new Response(null, { status: 204, headers: CORS }),
    },
  },
});
