import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { admin, siteOrigin } from "./team.server";
import { MAX_ORDER_LINES, autoRechargeSchema, cartAmount, cartItems, cartPackCounts, defaultAutoRecharge, allowedCommands, distributeSchema, giveableFor, evenShares, isShareable, memberCap, voiceCartSchema, VOICE_COMMAND_KEYS, type AutoRecharge, type VoiceCommand } from "./voice";

export type VoiceBuyer = { userId: string | null; name: string; role: "dirigeant" | "salarié" | "sous-traitant"; post: string; leader: boolean; allowed: VoiceCommand[]; credits: Record<"client" | "report" | "quote", number> };

/** Bénéficiaires possibles d'un achat : le dirigeant (réserve de l'entreprise), les salariés et les sous-traitants / extras qui ont un compte. Réservé au dirigeant. */
export const listVoiceBuyers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid().optional() }).parse(v ?? {}))
  .handler(async ({ data, context }) => {
    const own = await (data.companyId
      ? context.supabase.from("companies").select("id").eq("id", data.companyId).eq("owner_id", context.userId).maybeSingle()
      : context.supabase.from("companies").select("id").eq("owner_id", context.userId).maybeSingle());
    if (!own.data) return { owner: false as const, buyers: [] as VoiceBuyer[] };
    const companyId = (own.data as { id: string }).id;
    const svc = await admin();
    const [emps, works, pool, personal, teams] = await Promise.all([
      svc.from("employees").select("id,name,user_id,job_title,team_id").eq("company_id", companyId).not("user_id", "is", null).order("name"),
      svc.from("external_workers").select("display_name,user_id,status,trade").eq("company_id", companyId).not("user_id", "is", null).eq("status", "actif").order("display_name"),
      svc.from("voice_credits").select("command,credits").eq("company_id", companyId),
      svc.from("voice_user_credits").select("user_id,command,credits").eq("company_id", companyId),
      svc.from("teams").select("name,leader_employee_id").eq("company_id", companyId),
    ]);
    const zero = () => ({ client: 0, report: 0, quote: 0 });
    const fill = (rows: { command: string; credits: number }[]) => { const c = zero(); for (const r of rows) if (r.command in c) c[r.command as keyof typeof c] = r.credits; return c; };
    const persRows = (personal.data ?? []) as { user_id: string; command: string; credits: number }[];
    const leaders = new Map(((teams.data ?? []) as { name: string; leader_employee_id: string | null }[]).filter((t) => t.leader_employee_id).map((t) => [t.leader_employee_id as string, t.name]));
    const buyers: VoiceBuyer[] = [{ userId: null, name: "Moi (réserve de l’entreprise)", role: "dirigeant", post: "", leader: false, allowed: allowedCommands(true), credits: fill((pool.data ?? []) as { command: string; credits: number }[]) }];
    for (const e of (emps.data ?? []) as { id: string; name: string; user_id: string; job_title: string | null }[]) buyers.push({ userId: e.user_id, name: e.name, role: "salarié", post: [leaders.has(e.id) ? "Chef d’équipe" : "", e.job_title ?? ""].filter(Boolean).join(" · "), leader: leaders.has(e.id), allowed: allowedCommands(leaders.has(e.id)), credits: fill(persRows.filter((r) => r.user_id === e.user_id)) });
    for (const w of (works.data ?? []) as { display_name: string; user_id: string; trade: string | null }[]) buyers.push({ userId: w.user_id, name: w.display_name, role: "sous-traitant", post: w.trade ?? "", leader: false, allowed: allowedCommands(false), credits: fill(persRows.filter((r) => r.user_id === w.user_id)) });
    return { owner: true as const, buyers };
  });

/** Panier de crédits vocaux : une commande enregistrée côté serveur, UN seul paiement Stripe pour tous les bénéficiaires et toutes les commandes. */
export const startVoiceCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ lines: z.array(voiceCartSchema).min(1).max(MAX_ORDER_LINES) }).parse(v))
  .handler(async ({ data, context }) => {
    const { createVoiceCheckoutSession, createCustomer } = await import("./stripe.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: company, error } = await context.supabase.from("companies").select("id,name,email,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
    if (error || !company) throw new Error("Seul le dirigeant peut acheter des commandes vocales.");
    const svc = await admin();
    // L'achat alimente la réserve de l'entreprise ; la répartition entre personnes se fait ensuite dans « Distribution de crédits », sans nouveau paiement.
    if (data.lines.some((l) => l.userId !== null)) throw new Error("L’achat se fait pour la réserve de l’entreprise : distribuez ensuite les commandes dans « Distribution de crédits ».");
    const amount = cartAmount(data.lines);
    if (amount <= 0) throw new Error("Panier vide.");
    const order = await (supabaseAdmin as unknown as SupabaseClient).from("voice_orders").insert({ company_id: company.id, created_by: context.userId, items: cartItems(data.lines), amount_cents: amount }).select("id").single();
    if (order.error || !order.data) throw new Error("Commande non enregistrée.");
    let customerId = company.stripe_customer_id;
    if (!customerId) {
      customerId = (await createCustomer({ companyId: company.id, email: company.email, name: company.name })).id;
      const saved = await supabaseAdmin.from("companies").update({ stripe_customer_id: customerId }).eq("id", company.id);
      if (saved.error) throw new Error("Client de paiement non enregistré");
    }
    const auto = await svc.from("voice_autorecharge").select("enabled,consent_at").eq("company_id", company.id).maybeSingle();
    const saveCard = Boolean((auto.data as { enabled: boolean; consent_at: string | null } | null)?.enabled && (auto.data as { consent_at: string | null }).consent_at);
    const session = await createVoiceCheckoutSession({ companyId: company.id, customerId, origin: siteOrigin(), orderId: (order.data as { id: string }).id, packs: cartPackCounts(data.lines), saveCard });
    return { url: session.url };
  });

async function ownerCompany(context: { supabase: unknown; userId: string }) {
  const r = await (context.supabase as SupabaseClient).from("companies").select("id,stripe_customer_id").eq("owner_id", context.userId).maybeSingle();
  if (!r.data) throw new Error("Réservé au dirigeant de l’entreprise.");
  return r.data as { id: string; stripe_customer_id: string | null };
}

/** Réglages du rachat automatique + dépense automatique du mois. Réservé au dirigeant. */
export const getAutoRecharge = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const company = await ownerCompany(context);
    const svc = await admin();
    const since = new Date(); since.setUTCDate(1); since.setUTCHours(0, 0, 0, 0);
    const [cfg, spent] = await Promise.all([
      svc.from("voice_autorecharge").select("enabled,threshold,pack,commands,monthly_cap_cents,consent_at,last_error").eq("company_id", company.id).maybeSingle(),
      svc.from("voice_orders").select("amount_cents").eq("company_id", company.id).eq("auto", true).eq("status", "paid").gte("created_at", since.toISOString()),
    ]);
    const c = cfg.data as { enabled: boolean; threshold: number; pack: AutoRecharge["pack"]; commands: AutoRecharge["commands"]; monthly_cap_cents: number; consent_at: string | null; last_error: string } | null;
    const d = defaultAutoRecharge();
    return {
      settings: c ? { enabled: c.enabled, threshold: c.threshold, pack: c.pack, commands: c.commands, monthlyCapCents: c.monthly_cap_cents, consent: Boolean(c.consent_at) } : d,
      lastError: c?.last_error ?? "", spentCents: ((spent.data ?? []) as { amount_cents: number }[]).reduce((s, r) => s + r.amount_cents, 0),
      hasCustomer: Boolean(company.stripe_customer_id),
    };
  });

/** Active, modifie ou coupe le rachat automatique. L'activation exige le consentement explicite du dirigeant. */
export const saveAutoRecharge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => autoRechargeSchema.parse(v))
  .handler(async ({ data, context }) => {
    const company = await ownerCompany(context);
    if (data.enabled && !data.consent) throw new Error("Cochez votre accord au prélèvement automatique pour activer le rachat.");
    const svc = await admin();
    const prev = await svc.from("voice_autorecharge").select("consent_at").eq("company_id", company.id).maybeSingle();
    const consentAt = data.enabled ? ((prev.data as { consent_at: string | null } | null)?.consent_at ?? new Date().toISOString()) : ((prev.data as { consent_at: string | null } | null)?.consent_at ?? null);
    const saved = await svc.from("voice_autorecharge").upsert({ company_id: company.id, enabled: data.enabled, threshold: data.threshold, pack: data.pack, commands: data.commands, monthly_cap_cents: data.monthlyCapCents, consent_at: data.enabled ? consentAt : null, consent_by: data.enabled ? context.userId : null, last_error: "", updated_at: new Date().toISOString() });
    if (saved.error) throw new Error("Réglages non enregistrés.");
    return { ok: true };
  });

async function leaderScope(userId: string) {
  const svc = await admin();
  const emp = await svc.from("employees").select("id,company_id,name").eq("user_id", userId).maybeSingle();
  const me = emp.data as { id: string; company_id: string; name: string } | null;
  if (!me) return null;
  const team = await svc.from("teams").select("id,name").eq("company_id", me.company_id).eq("leader_employee_id", me.id).maybeSingle();
  const t = team.data as { id: string; name: string } | null;
  if (!t) return null;
  return { svc, me, team: t };
}

/** Espace du chef d'équipe : ses commandes (reçues, donnables) et les membres de son équipe avec leur niveau en comptes rendus. */
export const getTeamVoice = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sc = await leaderScope(context.userId);
    if (!sc) return { leader: false as const };
    const [members, mine, wv] = await Promise.all([
      sc.svc.from("employees").select("name,user_id,job_title").eq("company_id", sc.me.company_id).eq("team_id", sc.team.id).not("user_id", "is", null).neq("id", sc.me.id).order("name"),
      sc.svc.from("voice_user_credits").select("user_id,command,credits,received,keep_waiver").eq("company_id", sc.me.company_id),
      sc.svc.from("voice_waiver_requests").select("id,qty,status,note,created_at").eq("company_id", sc.me.company_id).eq("leader_user", context.userId).order("created_at", { ascending: false }).limit(1),
    ]);
    const all = (mine.data ?? []) as { user_id: string; command: string; credits: number; received: number; keep_waiver?: number }[];
    const rows = all.filter((r) => r.user_id === context.userId);
    const balances = VOICE_COMMAND_KEYS.map((c) => { const r = rows.find((x) => x.command === c); const credits = r?.credits ?? 0, received = r?.received ?? 0; return { command: c, credits, received, canGive: giveableFor(c, credits, received, r?.keep_waiver ?? 0), shareable: isShareable(c) }; });
    const list = (members.data ?? []) as { name: string; user_id: string; job_title: string | null }[];
    const have = list.map((m) => all.find((r) => r.user_id === m.user_id && r.command === "report")?.credits ?? 0);
    const room = balances.find((b) => b.command === "report")?.canGive ?? 0;
    const lastWaiver = ((wv.data ?? []) as { id: string; qty: number; status: string; note: string }[])[0] ?? null;
    return { leader: true as const, team: sc.team.name, balances, waiver: lastWaiver ? { qty: lastWaiver.qty, status: lastWaiver.status, note: lastWaiver.note } : null, members: list.map((m, i) => ({ userId: m.user_id, name: m.name, post: m.job_title ?? "", reportCredits: have[i] ?? 0, canReceive: memberCap(room, have, i) })) };
  });

async function teamMemberIds(sc: NonNullable<Awaited<ReturnType<typeof leaderScope>>>) {
  const r = await sc.svc.from("employees").select("user_id").eq("company_id", sc.me.company_id).eq("team_id", sc.team.id).not("user_id", "is", null).neq("id", sc.me.id);
  return ((r.data ?? []) as { user_id: string }[]).map((x) => x.user_id);
}
const giveError = (v: { reason?: string; max?: number; keep?: number }) =>
  v.reason === "command" ? "Seuls les comptes rendus se redistribuent : vous gardez vos commandes « nouveau client » et « devis »."
  : v.reason === "floor" ? `Vous devez garder ${v.keep ?? 0} commande(s) pour vous : il ne vous reste rien à donner.`
  : v.reason === "fair" ? `Partage équitable : ce membre peut recevoir ${v.max ?? 0} commande(s) au maximum pour l’instant, afin que chacun de l’équipe soit servi.`
  : v.reason === "member" ? "Ce salarié ne fait pas partie de votre équipe." : "Vous n’avez pas de commandes à donner.";

/** Le chef d'équipe donne des comptes rendus à un membre, sans descendre sous son quota et sans favoriser un membre au détriment des autres. */
export const giveTeamVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ toUserId: z.string().uuid(), command: z.enum(VOICE_COMMAND_KEYS), qty: z.number().int().min(1).max(1000) }).parse(v))
  .handler(async ({ data, context }) => {
    const sc = await leaderScope(context.userId);
    if (!sc) throw new Error("Réservé au chef d’équipe.");
    const members = await teamMemberIds(sc);
    const r = await sc.svc.rpc("voice_transfer", { _company: sc.me.company_id, _from: context.userId, _to: data.toUserId, _command: data.command, _qty: data.qty, _members: members });
    const v = r.data as { ok?: boolean; reason?: string; max?: number; keep?: number; left?: number } | null;
    if (r.error || !v) throw new Error("Don impossible, réessayez.");
    if (!v.ok) throw new Error(giveError(v));
    return { left: v.left ?? 0 };
  });

/** Répartit d'un coup, à niveau égal, tout ce que le chef d'équipe peut donner en comptes rendus : les moins pourvus d'abord. */
export const shareTeamVoiceEvenly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const sc = await leaderScope(context.userId);
    if (!sc) throw new Error("Réservé au chef d’équipe.");
    const members = await teamMemberIds(sc);
    if (members.length === 0) throw new Error("Aucun membre de votre équipe n’a de compte LENK OS.");
    const rows = await sc.svc.from("voice_user_credits").select("user_id,credits,received,keep_waiver").eq("company_id", sc.me.company_id).eq("command", "report");
    const all = (rows.data ?? []) as { user_id: string; credits: number; received: number; keep_waiver?: number }[];
    const me = all.find((r) => r.user_id === context.userId);
    const room = giveableFor("report", me?.credits ?? 0, me?.received ?? 0, (me as { keep_waiver?: number } | undefined)?.keep_waiver ?? 0);
    if (room <= 0) throw new Error("Il ne vous reste aucune commande « compte rendu » à donner (vous gardez 25 %).");
    const have = members.map((m) => all.find((r) => r.user_id === m)?.credits ?? 0);
    const shares = evenShares(room, have);
    let given = 0;
    for (let i = 0; i < members.length; i++) {
      const qty = shares[i] ?? 0;
      if (qty < 1) continue;
      const r = await sc.svc.rpc("voice_transfer", { _company: sc.me.company_id, _from: context.userId, _to: members[i], _command: "report", _qty: qty, _members: members });
      const v = r.data as { ok?: boolean; reason?: string; max?: number; keep?: number } | null;
      if (r.error || !v?.ok) throw new Error(v ? giveError(v) : "Partage interrompu, réessayez.");
      given += qty;
    }
    return { given, members: shares.filter((q) => q > 0).length };
  });

/** Distribution : le dirigeant envoie des commandes de la réserve de l'entreprise à des salariés / sous-traitants (sans nouveau paiement). Les commandes « nouveau client » et « devis » ne vont qu'aux chefs d'équipe. */
export const distributeVoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => distributeSchema.parse(v))
  .handler(async ({ data, context }) => {
    const company = await ownerCompany(context);
    const svc = await admin();
    const ids = [...new Set(data.lines.map((l) => l.userId))];
    const [emps, works, teams] = await Promise.all([
      svc.from("employees").select("id,user_id").eq("company_id", company.id).in("user_id", ids),
      svc.from("external_workers").select("user_id").eq("company_id", company.id).eq("status", "actif").in("user_id", ids),
      svc.from("teams").select("leader_employee_id").eq("company_id", company.id),
    ]);
    const leaderIds = new Set(((teams.data ?? []) as { leader_employee_id: string | null }[]).map((t) => t.leader_employee_id).filter(Boolean));
    const empRows = (emps.data ?? []) as { id: string; user_id: string }[];
    const known = new Map<string, boolean>(); // user_id -> est chef d'équipe
    for (const e of empRows) known.set(e.user_id, leaderIds.has(e.id));
    for (const w of (works.data ?? []) as { user_id: string }[]) if (!known.has(w.user_id)) known.set(w.user_id, false);
    for (const l of data.lines) {
      if (!known.has(l.userId)) throw new Error("Un des bénéficiaires n’appartient pas à votre entreprise.");
      if (!allowedCommands(known.get(l.userId) === true).includes(l.command)) throw new Error("Seuls les chefs d’équipe reçoivent des commandes « nouveau client » et « devis » : les autres reçoivent uniquement le compte rendu.");
    }
    const merged = new Map<string, { userId: string; command: string; qty: number }>();
    for (const l of data.lines) { const k = `${l.userId}|${l.command}`; const cur = merged.get(k); merged.set(k, { userId: l.userId, command: l.command, qty: (cur?.qty ?? 0) + l.qty }); }
    const r = await svc.rpc("voice_distribute", { _company: company.id, _items: [...merged.values()] });
    const v = r.data as { ok?: boolean; reason?: string; command?: string; available?: number } | null;
    if (r.error || !v) throw new Error("Distribution impossible, réessayez.");
    if (!v.ok) throw new Error(`La réserve ne suffit pas pour « ${({ client: "Nouveau client", report: "Compte rendu", quote: "Devis" } as Record<string, string>)[v.command ?? ""] ?? v.command} » : il reste ${v.available ?? 0} commande(s). Achetez-en d’abord.`);
    const { maybeAutoRecharge } = await import("./voice-autorecharge.server");
    for (const c of new Set(data.lines.map((l) => l.command))) await maybeAutoRecharge(svc, company.id, c, undefined, "company");
    return { ok: true, count: merged.size };
  });

/** Chef d'équipe : demande à la direction l'autorisation de donner au-delà de son quota de 25 %. Une seule demande en attente à la fois. */
export const requestVoiceWaiver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ qty: z.number().int().min(1).max(1000) }).parse(v))
  .handler(async ({ data, context }) => {
    const sc = await leaderScope(context.userId);
    if (!sc) throw new Error("Réservé au chef d’équipe.");
    const pend = await sc.svc.from("voice_waiver_requests").select("id", { count: "exact", head: true }).eq("company_id", sc.me.company_id).eq("leader_user", context.userId).eq("status", "pending");
    if ((pend.count ?? 0) > 0) throw new Error("Une demande est déjà en attente de la direction.");
    const mine = await sc.svc.from("voice_user_credits").select("credits,received,keep_waiver").eq("company_id", sc.me.company_id).eq("user_id", context.userId).eq("command", "report").maybeSingle();
    const row = mine.data as { credits: number; received: number; keep_waiver: number } | null;
    if (!row || row.credits < 1) throw new Error("Vous n’avez plus de commandes « compte rendu » à donner.");
    const saved = await sc.svc.from("voice_waiver_requests").insert({ company_id: sc.me.company_id, leader_user: context.userId, leader_name: sc.me.name, qty: data.qty });
    if (saved.error) throw new Error("Demande non enregistrée.");
    return { ok: true };
  });

/** Dirigeant : demandes d'autorisation en attente. */
export const listVoiceWaivers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const own = await (context.supabase as SupabaseClient).from("companies").select("id").eq("owner_id", context.userId).maybeSingle();
    if (!own.data) return [] as { id: string; leader: string; qty: number; createdAt: string }[];
    const svc = await admin();
    const r = await svc.from("voice_waiver_requests").select("id,leader_name,qty,created_at").eq("company_id", (own.data as { id: string }).id).eq("status", "pending").order("created_at");
    return ((r.data ?? []) as { id: string; leader_name: string; qty: number; created_at: string }[]).map((w) => ({ id: w.id, leader: w.leader_name, qty: w.qty, createdAt: w.created_at }));
  });

export const decideVoiceWaiver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid(), approve: z.boolean(), note: z.string().trim().max(300).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const company = await ownerCompany(context);
    const svc = await admin();
    const r = await svc.rpc("voice_decide_waiver", { _id: data.id, _company: company.id, _approve: data.approve, _by: context.userId, _note: data.note });
    const v = r.data as { ok?: boolean; reason?: string } | null;
    if (r.error || !v?.ok) throw new Error(v?.reason === "done" ? "Cette demande a déjà été traitée." : "Décision non enregistrée.");
    return { ok: true };
  });
