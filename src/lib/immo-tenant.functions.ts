import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hashPortalToken, portalTokenSchema } from "./client-portal";

type Db = SupabaseClient;
const DAY = 86_400_000;
const BUCKET = "immo-docs";
const password = z.string().min(10, "10 caractères minimum").max(72);
const admin = async () =>
  (await import("@/integrations/supabase/client.server")).supabaseAdmin as unknown as Db;
const b64Max = (mb: number) => Math.ceil((mb * 1024 * 1024 * 4) / 3) + 8;
export const TICKET_TYPES = [
  "Plomberie / fuite",
  "Électricité",
  "Chauffage / eau chaude",
  "Serrurerie / clés",
  "Humidité / moisissures",
  "Menuiserie / fenêtres",
  "Électroménager fourni",
  "Nuisibles",
  "Parties communes",
  "Autre",
] as const;
export const TICKET_PRIORITIES = ["Basse", "Normale", "Urgente"] as const;
const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const fileSchema = z.object({
  name: z.string().max(120),
  mime: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  data: z.string().min(20).max(b64Max(5)),
});

async function upload(db: Db, path: string, f: z.infer<typeof fileSchema>) {
  const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("Fichier trop lourd (5 Mo maximum).");
  const r = await db.storage.from(BUCKET).upload(path, bytes, { contentType: f.mime });
  if (r.error) throw new Error("Fichier non enregistré, réessayez.");
}
const rls = (c: { supabase: unknown }) => c.supabase as Db;
const rand = () => crypto.randomUUID().slice(0, 8);

/* ───────────── Côté agence ───────────── */

/** L'agence invite le locataire d'un bail : lien à usage unique (7 jours) envoyé à l'e-mail du bail. */
export const inviteTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        leaseId: z.string().uuid(),
        origin: z.string().url().max(200),
        send: z.boolean().default(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const lease = await rls(context)
      .from("immo_leases")
      .select("id,tenant_name,tenant_email")
      .eq("company_id", data.companyId)
      .eq("id", data.leaseId)
      .maybeSingle();
    const l = lease.data as { tenant_name: string; tenant_email: string } | null;
    if (!l) throw new Error("Bail introuvable.");
    if (!l.tenant_email.includes("@"))
      throw new Error(
        "Renseignez d'abord l'e-mail du locataire dans le bail (« Modifier ») : il sert d'identifiant de connexion.",
      );
    const db = await admin();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const ins = await db.from("immo_tenant_invites").insert({
      company_id: data.companyId,
      lease_id: data.leaseId,
      token_hash: await hashPortalToken(token),
      expires_at: new Date(Date.now() + 7 * DAY).toISOString(),
    });
    if (ins.error) throw new Error("Invitation non créée.");
    const link = `${data.origin.replace(/\/+$/, "")}/espace-locataire?invite=${token}`;
    let emailed = false;
    try {
      const co = (
        await db.from("companies").select("name,email").eq("id", data.companyId).maybeSingle()
      ).data as { name: string; email: string | null } | null;
      const { sendEmail } = await import("./email.server");
      const { buttonEmail } = await import("./email-button.server");
      const mail = buttonEmail({
        greeting: `Bonjour ${l.tenant_name},`,
        paragraphs: [
          "Votre agence vous ouvre un espace pour retrouver votre bail, vos quittances, l'échéance de votre assurance, et signaler un problème dans votre logement.",
        ],
        buttonLabel: "Accéder à mon espace locataire",
        url: link,
        note: "Ce lien est valable 7 jours : il vous permet de créer votre mot de passe.",
        signature: co?.name ?? "",
      });
      await sendEmail({
        to: l.tenant_email,
        subject: `${co?.name ?? "Votre agence"} : accédez à votre espace locataire`,
        text: mail.text,
        html: mail.html,
        replyTo: co?.email || undefined,
        fromName: co?.name,
      });
      emailed = true;
    } catch {
      /* envoi non configuré : le lien reste à transmettre à la main */
    }
    return { link, email: l.tenant_email, emailed };
  });

export type TicketRow = {
  id: string;
  subject: string;
  description: string;
  type: string;
  priority: string;
  availability: string;
  status: string;
  agency_note: string;
  photo_paths: string[];
  doc_paths: string[];
  expense_id: string | null;
  quote_amount: number | null;
  quote_label: string;
  owner_decision: "" | "en_attente" | "accepte" | "refuse";
  owner_comment: string;
  owner_decided_at: string | null;
  created_at: string;
  created_by: string;
  tenant_name: string;
  address: string;
};

export const listTickets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    const t = await rls(context)
      .from("immo_tickets")
      .select("*")
      .eq("company_id", data.companyId)
      .order("created_at", { ascending: false })
      .limit(300);
    if (t.error) throw new Error("Tickets indisponibles.");
    const rows = (t.data ?? []) as (TicketRow & { lease_id: string; property_id: string | null })[];
    const leases = await rls(context)
      .from("immo_leases")
      .select("id,tenant_name")
      .eq("company_id", data.companyId);
    const props = await rls(context)
      .from("immo_properties")
      .select("id,address,city")
      .eq("company_id", data.companyId);
    const ln = new Map(
      ((leases.data ?? []) as { id: string; tenant_name: string }[]).map((x) => [
        x.id,
        x.tenant_name,
      ]),
    );
    const pa = new Map(
      ((props.data ?? []) as { id: string; address: string; city: string }[]).map((x) => [
        x.id,
        [x.address, x.city].filter(Boolean).join(", "),
      ]),
    );
    return rows.map((r) => ({
      ...r,
      tenant_name: ln.get(r.lease_id) ?? "",
      address: r.property_id ? (pa.get(r.property_id) ?? "") : "",
    })) as TicketRow[];
  });

export const getTicketFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        ticketId: z.string().uuid(),
        path: z.string().max(300),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const t = await rls(context)
      .from("immo_tickets")
      .select("photo_paths,doc_paths")
      .eq("company_id", data.companyId)
      .eq("id", data.ticketId)
      .maybeSingle();
    const r = t.data as { photo_paths: string[]; doc_paths: string[] } | null;
    if (!r || ![...r.photo_paths, ...r.doc_paths].includes(data.path))
      throw new Error("Fichier introuvable.");
    const db = await admin();
    const u = await db.storage.from(BUCKET).createSignedUrl(data.path, 60);
    if (!u.data?.signedUrl) throw new Error("Lien indisponible.");
    return { url: u.data.signedUrl };
  });

/** L'agence traite un ticket. « Validé » crée la ligne dans Travaux des biens (montant à compléter). */
export const updateTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: z.string().uuid(),
        id: z.string().uuid(),
        status: z.enum(["Nouveau", "Validé", "En cours", "Résolu", "Refusé"]),
        note: z.string().max(1000).optional(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const cur = await rls(context)
      .from("immo_tickets")
      .select("id,subject,property_id,expense_id,lease_id,type")
      .eq("company_id", data.companyId)
      .eq("id", data.id)
      .maybeSingle();
    const t = cur.data as {
      subject: string;
      property_id: string | null;
      expense_id: string | null;
      lease_id: string;
      type: string;
    } | null;
    if (!t) throw new Error("Ticket introuvable.");
    let expenseId = t.expense_id;
    if (data.status !== "Nouveau" && data.status !== "Refusé" && !expenseId && t.property_id) {
      const ex = await rls(context)
        .from("immo_property_expenses")
        .insert({
          company_id: data.companyId,
          property_id: t.property_id,
          label: `Ticket locataire : ${t.subject}`.slice(0, 200),
          supplier: "",
          amount: 0,
          recoverable: false,
        })
        .select("id")
        .single();
      if (ex.error) throw new Error("Ligne « Travaux des biens » non créée.");
      expenseId = String((ex.data as { id: string }).id);
    }
    const up = await rls(context)
      .from("immo_tickets")
      .update({
        status: data.status,
        agency_note: data.note ?? "",
        expense_id: expenseId,
        updated_at: new Date().toISOString(),
      })
      .eq("company_id", data.companyId)
      .eq("id", data.id);
    if (up.error) throw new Error("Ticket non mis à jour.");
    if (data.status !== "Nouveau") {
      const db = await admin();
      await db
        .from("owner_alerts")
        .update({ resolved_at: new Date().toISOString() })
        .eq("company_id", data.companyId)
        .eq("kind", "immo_ticket")
        .eq("ref_id", data.id)
        .is("resolved_at", null);
    }
    return { ok: true, expenseCreated: Boolean(expenseId && !t.expense_id) };
  });

/* ───────────── Côté locataire ───────────── */

async function claim(db: Db, token: string) {
  const hash = await hashPortalToken(portalTokenSchema.parse(token));
  const r = await db
    .from("immo_tenant_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("token_hash", hash)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id,company_id,lease_id")
    .maybeSingle();
  const inv = r.data as { id: string; company_id: string; lease_id: string } | null;
  if (!inv)
    throw new Error(
      "Invitation invalide, déjà utilisée ou expirée. Demandez-en une nouvelle à votre agence.",
    );
  const l = await db
    .from("immo_leases")
    .select("tenant_email")
    .eq("id", inv.lease_id)
    .maybeSingle();
  const email = String((l.data as { tenant_email?: string } | null)?.tenant_email ?? "")
    .trim()
    .toLowerCase();
  return {
    inv,
    email,
    release: () => db.from("immo_tenant_invites").update({ used_at: null }).eq("id", inv.id),
  };
}

export const acceptTenantInvite = createServerFn({ method: "POST" })
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema, password }).parse(v))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    if (!email) {
      await release();
      throw new Error("Invitation invalide : demandez-en une nouvelle à votre agence.");
    }
    const created = await db.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
    });
    if (created.error || !created.data.user) {
      await release();
      if (/already|registered|exists/i.test(created.error?.message ?? ""))
        return { status: "exists" as const, email };
      throw new Error("Compte non créé, réessayez.");
    }
    const link = await db.from("immo_tenant_accounts").insert({
      company_id: inv.company_id,
      lease_id: inv.lease_id,
      user_id: created.data.user.id,
    });
    if (link.error) {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    return { status: "created" as const, email };
  });

export const claimTenantInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ token: portalTokenSchema }).parse(v))
  .handler(async ({ data, context }) => {
    const db = await admin();
    const { inv, email, release } = await claim(db, data.token);
    const me = await db.auth.admin.getUserById(context.userId);
    if (!email || String(me.data.user?.email ?? "").toLowerCase() !== email) {
      await release();
      throw new Error("Cette invitation est destinée à une autre adresse e-mail.");
    }
    const link = await db
      .from("immo_tenant_accounts")
      .insert({ company_id: inv.company_id, lease_id: inv.lease_id, user_id: context.userId });
    if (link.error && link.error.code !== "23505") {
      await release();
      throw new Error("Compte non rattaché, réessayez.");
    }
    return { ok: true };
  });

async function myLeases(db: Db, userId: string) {
  const a = await db
    .from("immo_tenant_accounts")
    .select("company_id,lease_id")
    .eq("user_id", userId);
  return (a.data ?? []) as { company_id: string; lease_id: string }[];
}
async function ownLease(db: Db, userId: string, leaseId: string) {
  const m = (await myLeases(db, userId)).find((x) => x.lease_id === leaseId);
  if (!m) throw new Error("Bail introuvable.");
  return m;
}

export const getTenantSpace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const db = await admin();
    const links = await myLeases(db, context.userId);
    const out = [];
    for (const m of links) {
      const l = (
        await db
          .from("immo_leases")
          .select(
            "id,ref,property_id,tenant_name,start_on,end_on,rent_hc,charges,deposit,payment_day,status,insurance_until,exit_on",
          )
          .eq("id", m.lease_id)
          .eq("company_id", m.company_id)
          .maybeSingle()
      ).data as {
        ref: string | null;
        property_id: string;
        start_on: string;
        end_on: string | null;
        rent_hc: number | string;
        charges: number | string;
        deposit: number | string;
        payment_day: number | null;
        status: string | null;
        insurance_until: string | null;
      } | null;
      if (!l) continue;
      const [co, pr, docs, tk] = await Promise.all([
        db.from("companies").select("name,email,phone").eq("id", m.company_id).maybeSingle(),
        db
          .from("immo_properties")
          .select("address,city")
          .eq("id", String(l.property_id))
          .maybeSingle(),
        db
          .from("immo_documents")
          .select("id,kind,label,period,storage_path,created_at")
          .eq("company_id", m.company_id)
          .eq("lease_id", m.lease_id)
          .in("kind", ["quittance", "bail_signe", "bail_modele", "edl_signe", "assurance"])
          .order("created_at", { ascending: false })
          .limit(60),
        db
          .from("immo_tickets")
          .select("id,subject,type,priority,status,agency_note,created_at")
          .eq("lease_id", m.lease_id)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      const documents = await Promise.all(
        (
          (docs.data ?? []) as {
            id: string;
            kind: string;
            label: string;
            period: string | null;
            storage_path: string;
          }[]
        ).map(async (d) => {
          const u = await db.storage.from(BUCKET).createSignedUrl(d.storage_path, 300);
          return {
            id: d.id,
            kind: d.kind,
            label: d.label,
            period: d.period,
            url: u.data?.signedUrl ?? "",
          };
        }),
      );
      const end = l.end_on ? new Date(`${String(l.end_on)}T12:00:00`).getTime() : null;
      out.push({
        leaseId: m.lease_id,
        agency: (co.data ?? { name: "", email: "", phone: "" }) as {
          name: string;
          email: string | null;
          phone: string | null;
        },
        property: pr.data
          ? [(pr.data as { address: string }).address, (pr.data as { city: string }).city]
              .filter(Boolean)
              .join(", ")
          : "",
        lease: {
          ref: String(l.ref ?? ""),
          start_on: String(l.start_on ?? ""),
          end_on: l.end_on ? String(l.end_on) : null,
          days_left: end ? Math.ceil((end - Date.now()) / DAY) : null,
          rent_hc: Number(l.rent_hc ?? 0),
          charges: Number(l.charges ?? 0),
          deposit: Number(l.deposit ?? 0),
          payment_day: Number(l.payment_day ?? 5),
          status: String(l.status ?? ""),
          insurance_until: l.insurance_until ? String(l.insurance_until) : null,
        },
        documents: documents.filter((d) => d.url),
        tickets: (tk.data ?? []) as {
          id: string;
          subject: string;
          type: string;
          priority: string;
          status: string;
          agency_note: string;
          created_at: string;
        }[],
      });
    }
    return out;
  });

export const createTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        leaseId: z.string().uuid(),
        subject: z.string().trim().min(3, "Indiquez un sujet").max(150),
        description: z.string().trim().max(2000).default(""),
        type: z.enum(TICKET_TYPES),
        priority: z.enum(TICKET_PRIORITIES),
        availability: z.string().trim().max(500).default(""),
        photos: z
          .array(fileSchema.refine((f) => f.mime !== "application/pdf"))
          .max(4)
          .default([]),
        docs: z.array(fileSchema).max(2).default([]),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    const m = await ownLease(db, context.userId, data.leaseId);
    const lease = (
      await db
        .from("immo_leases")
        .select("property_id,tenant_name")
        .eq("id", data.leaseId)
        .maybeSingle()
    ).data as { property_id: string; tenant_name: string } | null;
    const id = crypto.randomUUID();
    const photo_paths: string[] = [];
    const doc_paths: string[] = [];
    try {
      for (const [i, f] of data.photos.entries()) {
        const p = `${m.company_id}/tickets/${id}/p${i}-${rand()}.${EXT[f.mime]}`;
        await upload(db, p, f);
        photo_paths.push(p);
      }
      for (const [i, f] of data.docs.entries()) {
        const p = `${m.company_id}/tickets/${id}/d${i}-${rand()}.${EXT[f.mime]}`;
        await upload(db, p, f);
        doc_paths.push(p);
      }
    } catch (e) {
      await db.storage.from(BUCKET).remove([...photo_paths, ...doc_paths]);
      throw e;
    }
    const ins = await db.from("immo_tickets").insert({
      id,
      company_id: m.company_id,
      lease_id: data.leaseId,
      property_id: lease?.property_id ?? null,
      subject: data.subject,
      description: data.description,
      type: data.type,
      priority: data.priority,
      availability: data.availability,
      photo_paths,
      doc_paths,
      created_by: lease?.tenant_name ?? "",
    });
    if (ins.error) {
      await db.storage.from(BUCKET).remove([...photo_paths, ...doc_paths]);
      throw new Error("Ticket non envoyé, réessayez.");
    }
    const { raiseAlert } = await import("./owner-alerts.server");
    await raiseAlert(db, {
      companyId: m.company_id,
      kind: "immo_ticket",
      refId: id,
      level: "",
      title: `Ticket locataire (${data.priority}) : ${data.subject}`,
      message: `${lease?.tenant_name ?? "Un locataire"} signale : ${data.type}. À valider dans « Tickets d'intervention ».`,
    });
    if (data.priority === "Urgente") {
      try {
        const co = (
          await db.from("companies").select("name,email").eq("id", m.company_id).maybeSingle()
        ).data as { name: string; email: string | null } | null;
        if (co?.email) {
          const { sendEmail } = await import("./email.server");
          await sendEmail({
            to: co.email,
            subject: `URGENT – ticket locataire : ${data.subject}`,
            text: `${lease?.tenant_name ?? "Un locataire"} a ouvert un ticket urgent (${data.type}).\n\n${data.description}\n\nDisponibilités : ${data.availability || "non précisées"}\n\nTraitez-le dans « Tickets d'intervention ».`,
          });
        }
      } catch {
        /* l'alerte reste visible dans l'espace agence */
      }
    }
    return { id };
  });

export const sendAgencyMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        leaseId: z.string().uuid(),
        subject: z.string().trim().min(2).max(150),
        message: z.string().trim().min(3).max(3000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    const m = await ownLease(db, context.userId, data.leaseId);
    const co = (
      await db.from("companies").select("name,email").eq("id", m.company_id).maybeSingle()
    ).data as { name: string; email: string | null } | null;
    const l = (
      await db
        .from("immo_leases")
        .select("tenant_name,tenant_email")
        .eq("id", data.leaseId)
        .maybeSingle()
    ).data as { tenant_name: string; tenant_email: string } | null;
    if (!co?.email) throw new Error("L'agence n'a pas d'e-mail de contact renseigné.");
    const { sendEmail } = await import("./email.server");
    await sendEmail({
      to: co.email,
      subject: `Locataire ${l?.tenant_name ?? ""} : ${data.subject}`,
      text: `${data.message}\n\n— ${l?.tenant_name ?? ""} (${l?.tenant_email ?? ""}), message envoyé depuis l'espace locataire.`,
      replyTo: l?.tenant_email || undefined,
      fromName: l?.tenant_name || undefined,
    });
    return { ok: true };
  });

export const uploadInsurance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        leaseId: z.string().uuid(),
        validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
        file: fileSchema,
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const db = await admin();
    const m = await ownLease(db, context.userId, data.leaseId);
    const until = new Date(`${data.validUntil}T12:00:00`).getTime();
    if (Number.isNaN(until) || until < Date.now() - DAY)
      throw new Error("La date de fin de validité doit être à venir.");
    const path = `${m.company_id}/assurance/${data.leaseId}/${rand()}.${EXT[data.file.mime]}`;
    await upload(db, path, data.file);
    const ins = await db.from("immo_documents").insert({
      company_id: m.company_id,
      lease_id: data.leaseId,
      kind: "assurance",
      label: `Attestation d'assurance habitation (jusqu'au ${data.validUntil.split("-").reverse().join("/")})`,
      storage_path: path,
      size_bytes: Math.floor((data.file.data.length * 3) / 4),
    });
    if (ins.error) {
      await db.storage.from(BUCKET).remove([path]);
      throw new Error("Attestation non enregistrée, réessayez.");
    }
    await db
      .from("immo_leases")
      .update({ insurance_until: data.validUntil })
      .eq("id", data.leaseId)
      .eq("company_id", m.company_id);
    return { ok: true };
  });
