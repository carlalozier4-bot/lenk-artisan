import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalSpaceSchema, portalTokenSchema } from "./client-portal";

const DAY = 86_400_000;
const password = z.string().min(10, "10 caractères minimum").max(72);
type Db = import("@supabase/supabase-js").SupabaseClient;
const admin = async () => (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;

/** Le dirigeant invite un client : lien à usage unique (7 jours), envoyé par e-mail si l'envoi est configuré. */
export const createClientInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), clientId: z.string().uuid(), origin: z.string().url().max(200) }).parse(v))
  .handler(async ({ data, context }) => {
    const owner = await context.supabase.rpc("is_company_owner", { _company: data.companyId });
    if (!owner.data) throw new Error("Seul le dirigeant peut inviter un client");
    const db = await admin();
    const client = await db.from("clients").select("name,first_name,email").eq("company_id", data.companyId).eq("id", data.clientId).maybeSingle();
    const c = client.data as { name: string; first_name: string | null; email: string | null } | null;
    if (!c) throw new Error("Client introuvable");
    if (!c.email || !c.email.includes("@")) throw new Error("Renseignez d'abord l'e-mail du client dans sa fiche : il sert d'identifiant de connexion.");
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const ins = await db.from("client_invites").insert({ company_id: data.companyId, client_id: data.clientId, token_hash: await hashPortalToken(token), expires_at: new Date(Date.now() + 7 * DAY).toISOString() });
    if (ins.error) throw new Error("Invitation non créée");
    const link = `${data.origin.replace(/\/+$/, "")}/client-portal?invite=${token}`;
    let emailed = false;
    try {
      const co = await db.from("companies").select("name,email").eq("id", data.companyId).maybeSingle();
      const company = co.data as { name: string; email: string | null } | null;
      const { sendEmail } = await import("./email.server");
      await sendEmail({ to: c.email, subject: `${company?.name ?? "Votre entreprise"} : créez votre espace client`, text: `Bonjour ${[c.first_name, c.name].filter(Boolean).join(" ")},\n\nVotre entreprise vous ouvre un espace pour suivre l'avancement de vos travaux, voir les photos et retrouver vos factures.\n\nCréez votre mot de passe (lien valable 7 jours) :\n${link}\n\n${company?.name ?? ""}`, replyTo: company?.email || undefined, fromName: company?.name });
      emailed = true;
    } catch { /* envoi non configuré ou refusé : le lien reste à transmettre à la main */ }
    return { link, email: c.email, emailed };
  });

async function claim(db: Db, token: string) {
  const hash = await hashPortalToken(portalTokenSchema.parse(token));
  const r = await db.from("client_invites").update({ used_at: new Date().toISOString() }).eq("token_hash", hash).is("used_at", null).gt("expires_at", new Date().toISOString()).select("id,company_id,client_id").maybeSingle();
  const inv = r.data as { id: string; company_id: string; client_id: string } | null;
  if (!inv) throw new Error("Invitation invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre entreprise.");
  const cl = await db.from("clients").select("email").eq("company_id", inv.company_id).eq("id", inv.client_id).maybeSingle();
  const email = String((cl.data as { email?: string } | null)?.email ?? "").trim().toLowerCase();
  return { inv, email, release: () => db.from("client_invites").update({ used_at: null }).eq("id", inv.id) };
}

/** Le client crée son mot de passe depuis l'invitation. Identifiant : l'e-mail de sa fiche. */
export const acceptClientInvite = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema, password }).parse(v))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    if (!email) { await release(); throw new Error("Invitation invalide : demandez-en une nouvelle à votre entreprise."); }
    const created = await db.auth.admin.createUser({ email, password: data.password, email_confirm: true });
    if (created.error || !created.data.user) {
      await release();
      if (/already|registered|exists/i.test(created.error?.message ?? "")) return { status: "exists" as const, email };
      throw new Error("Compte non créé, réessayez.");
    }
    const link = await db.from("client_accounts").insert({ company_id: inv.company_id, client_id: inv.client_id, user_id: created.data.user.id });
    if (link.error) { await release(); throw new Error("Compte non rattaché, réessayez."); }
    return { status: "created" as const, email };
  });

/** Un client qui a déjà un compte (même e-mail) rattache l'invitation à son compte, une fois connecté. */
export const claimClientInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    const me = await db.auth.admin.getUserById(context.userId);
    if (!email || String(me.data.user?.email ?? "").toLowerCase() !== email) { await release(); throw new Error("Cette invitation est destinée à une autre adresse e-mail."); }
    const link = await db.from("client_accounts").insert({ company_id: inv.company_id, client_id: inv.client_id, user_id: context.userId });
    if (link.error && link.error.code !== "23505") { await release(); throw new Error("Compte non rattaché, réessayez."); }
    return { ok: true };
  });

/** Espaces du client connecté : un par entreprise qui l'a invité, chantiers rangés. */
export const readMyClientSpaces = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const r = await context.supabase.rpc("read_my_client_spaces" as never);
    if (r.error) throw new Error("Espace indisponible");
    const spaces = z.array(portalSpaceSchema).parse(r.data ?? []);
    const db = await admin();
    const { withVipLock } = await import("./client-vip.server");
    const items = await withVipLock(db, spaces.flatMap((s) => s.projects.map((p) => ({ company: s.company, ...p }))));
    const { attachReports } = await import("./portal-reports.server");
    const withReports = await attachReports(db, items);
    return Promise.all(withReports.map(async (item) => {
      const photos = await Promise.all(item.photos.map(async (photo) => { const u = await db.storage.from(photo.bucket).createSignedUrl(photo.path, 60); return { ...photo, url: u.data?.signedUrl ?? "" }; }));
      return { ...item, photos: photos.filter((p) => p.url) };
    }));
  });
