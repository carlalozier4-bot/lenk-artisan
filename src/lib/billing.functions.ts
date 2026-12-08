import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SIZE_BANDS, isPackKey, isPlanKey, profileForUnits, soloEligible } from "./billing";

/** Origine publique du site, déduite de la requête (jamais fournie par le navigateur dans le corps). */
function siteOrigin(): string {
  const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host");
  const proto = getRequestHeader("x-forwarded-proto") ?? "https";
  if (!host) throw new Error("Adresse du site introuvable");
  return `${proto}://${host}`;
}

export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ plan: z.string().refine(isPlanKey), pay: z.enum(["full", "x3"]).optional(), setup: z.boolean().optional(), profile: z.enum(["societe", "societe_s", "societe_l", "solo"]).optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const { createCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Seul le propriétaire (RLS : owner_id) peut acheter pour son entreprise.
    const read = () => context.supabase.from("companies").select("id,name,email,stripe_customer_id,plan,subscription_status,legal_form,tax_regime,has_employees").eq("owner_id", context.userId).maybeSingle();
    let { data: company, error } = await read();
    if (error) throw new Error("Entreprise introuvable. Réessayez.");
    if (!company) {
      // Le paiement précède le paramétrage : l'entreprise est créée avec les informations saisies à l'inscription, le reste se règle après le paiement.
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(context.userId);
      const meta = (u?.user?.user_metadata ?? {}) as Record<string, unknown>;
      const name = String(meta["company_name"] ?? "").trim();
      if (name.length < 2) throw new Error("Nom d'entreprise manquant : reprenez la création de compte.");
      const siret = String(meta["siret"] ?? "").replace(/\D/g, "").slice(0, 14);
      const tax = ["micro_acre", "micro_classique", "societe_is"].includes(String(meta["tax_regime"])) ? String(meta["tax_regime"]) : "micro_classique";
      const created = await supabaseAdmin.from("companies").insert({ owner_id: context.userId, name, siret, email: u?.user?.email ?? "", tax_regime: tax, acre: tax === "micro_acre" }).select("id").single();
      if (created.error) throw new Error("Création de l'entreprise impossible. Réessayez.");
      ({ data: company, error } = await read());
      if (error || !company) throw new Error("Entreprise introuvable. Réessayez.");
    }
    if (company.subscription_status === "active") throw new Error("Une offre est déjà active : utilisez « Gérer mon abonnement ».");
    const profile = data.profile ?? "societe";
    if (profile === "solo" && !soloEligible(company.legal_form, company.tax_regime, company.has_employees)) throw new Error("Le tarif solo est réservé aux entrepreneurs individuels et micro-entrepreneurs sans salarié. Votre statut ne correspond pas : choisissez le tarif société.");
    if (profile !== "solo") {
      // Le palier société doit correspondre au nombre de véhicules en parc déjà saisis (le paiement peut précéder le paramétrage : 0 véhicule = pas de contrôle).
      const { count } = await (supabaseAdmin as unknown as { from: (t: string) => any }).from("auto_vehicles").select("id", { count: "exact", head: true }).eq("company_id", company.id).not("status", "in", "(\"Vendu / Livré\",\"Annulé / Restitué\")"); // eslint-disable-line @typescript-eslint/no-explicit-any
      if (count && profileForUnits(count) !== profile) throw new Error(`Vous avez ${count} véhicules en stock : choisissez le palier « ${SIZE_BANDS.find((b) => b.profile === profileForUnits(count))?.label} ».`);
    }
    let customerId = company.stripe_customer_id;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: company.id, email: company.email, name: company.name })).id;
      const saved = await supabaseAdmin.from("companies").update({ stripe_customer_id: customerId }).eq("id", company.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const session = await createCheckoutSession({ plan: data.plan as import("./billing").PlanKey, ...(data.pay ? { pay: data.pay } : {}), ...(data.setup ? { setup: true } : {}), profile, companyId: company.id, customerId, origin: siteOrigin() });
    return { url: session.url };
  });

export const openBillingPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createPortalSession } = await import("./stripe.server");
    const { data: company } = await context.supabase.from("companies").select("stripe_customer_id, commitment_ends_on").eq("owner_id", context.userId).maybeSingle();
    if (!company?.stripe_customer_id) throw new Error("Aucun abonnement à gérer pour le moment.");
    // Engagement ferme de 24 mois (Essentiel, Accompagné) : le portail ne propose pas la résiliation avant son terme.
    const underCommitment = !!company.commitment_ends_on && company.commitment_ends_on > new Date().toISOString().slice(0, 10);
    const session = await createPortalSession({ customerId: company.stripe_customer_id, origin: siteOrigin(), underCommitment });
    return { url: session.url };
  });

/** Achat de lectures IA : réservé au propriétaire de l'entreprise (RLS : owner_id). */
/** Option « lectures illimitées » : réservée au propriétaire d'une entreprise ayant une offre active. */
export const startUnlimitedCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createUnlimitedCheckoutSession } = await import("./stripe.server");
    const { data: company, error } = await context.supabase.from("companies").select("id,stripe_customer_id,subscription_status").eq("owner_id", context.userId).maybeSingle();
    if (error || !company) throw new Error("Créez d'abord votre entreprise dans Paramètres.");
    if (company.subscription_status !== "active") throw new Error("L'option illimitée s'ajoute à une offre active.");
    if (!company.stripe_customer_id) throw new Error("Aucun compte de paiement : activez d'abord votre offre.");
    const session = await createUnlimitedCheckoutSession({ companyId: company.id, customerId: company.stripe_customer_id, origin: siteOrigin() });
    return { url: session.url };
  });

export const startPackCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ pack: z.string().refine(isPackKey) }).parse(v))
  .handler(async ({ data, context }) => {
    const { createPackCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: company, error } = await context.supabase.from("companies").select("id,name,email,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
    if (error || !company) throw new Error("Créez d'abord votre entreprise dans Paramètres.");
    let customerId = company.stripe_customer_id;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: company.id, email: company.email, name: company.name })).id;
      const saved = await supabaseAdmin.from("companies").update({ stripe_customer_id: customerId }).eq("id", company.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const session = await createPackCheckoutSession({ pack: data.pack as import("./billing").PackKey, companyId: company.id, customerId, origin: siteOrigin(), saveCard: await (await import("./ai-autorecharge.server")).wantsSavedCard(supabaseAdmin as never, company.id) });
    return { url: session.url };
  });

/** Achat d'un pack de chantiers VIP supplémentaires : paiement unique Stripe, crédité par le webhook. Réservé au dirigeant. */
export const startVipPackCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { createVipPackCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: company, error } = await context.supabase.from("companies").select("id,name,email,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
    if (error || !company) throw new Error("Seul le dirigeant peut acheter des chantiers VIP.");
    let customerId = company.stripe_customer_id;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: company.id, email: company.email, name: company.name })).id;
      const saved = await supabaseAdmin.from("companies").update({ stripe_customer_id: customerId }).eq("id", company.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const session = await createVipPackCheckoutSession({ companyId: company.id, customerId, origin: siteOrigin() });
    return { url: session.url };
  });
