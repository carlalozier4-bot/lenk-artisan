import { createServerFn } from "@tanstack/react-start";
import { attachRecoverableExpenses } from "./immo-recharges";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Row } from "./immo";
import type { ImmoDb } from "./immo-persist";
import {
  addMonthsIso,
  leasesMissingCall,
  matchRentTransactions,
  monthStart,
  ownerStatement,
  r2,
  rentCallAmounts,
  revisedRent,
} from "./immo-rental";

const db = (context: { supabase: unknown }) => context.supabase as ImmoDb;
const company = z.string().uuid();
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide");
const isoMonth = z.string().regex(/^\d{4}-\d{2}$/, "Mois invalide");
const parisToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });

/** Crée l'appel de loyer du mois pour chaque bail en cours qui n'en a pas encore (prorata le mois d'entrée et de sortie). */
export const generateRentCalls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company, month: isoMonth }).parse(v))
  .handler(async ({ data, context }) => {
    const s = db(context),
      period = monthStart(data.month);
    const [leases, calls] = await Promise.all([
      s.from("immo_leases").select("*").eq("company_id", data.companyId),
      s.from("immo_rent_calls").select("id,lease_id,period").eq("company_id", data.companyId),
    ]);
    if (leases.error) throw new Error(leases.error.message);
    if (calls.error) throw new Error(calls.error.message);
    const missing = leasesMissingCall(
      (leases.data ?? []) as Row[],
      (calls.data ?? []) as Row[],
      period,
    );
    const rows = missing.map((l) => {
      const a = rentCallAmounts(l, period)!;
      return {
        company_id: data.companyId,
        lease_id: l.id,
        period,
        rent_hc: a.rent_hc,
        charges: a.charges,
      };
    });
    if (rows.length) {
      const ins = await s.from("immo_rent_calls").insert(rows);
      if (ins.error) throw new Error(ins.error.message);
    }
    const refactured = await attachRecoverableExpenses(s as never, data.companyId);
    return { created: rows.length, refactured };
  });

/** Enregistre un encaissement (total ou partiel) sur un appel de loyer. */
export const recordRentPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        callId: z.string().uuid(),
        amount: z.number().positive().max(1_000_000),
        paidOn: isoDay,
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: call, error } = await s
      .from("immo_rent_calls")
      .select("id,amount_due,amount_paid")
      .eq("id", data.callId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!call) throw new Error("Appel de loyer introuvable");
    const paid = r2(Number(call.amount_paid) + data.amount);
    if (paid > Number(call.amount_due) + 0.001)
      throw new Error(
        `Le montant dépasse le solde : il reste ${r2(Number(call.amount_due) - Number(call.amount_paid)).toLocaleString("fr-FR")} € à encaisser.`,
      );
    const up = await s
      .from("immo_rent_calls")
      .update({ amount_paid: paid, paid_on: data.paidOn })
      .eq("id", data.callId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { paid };
  });

/** Note qu'une relance a été envoyée pour un appel de loyer. */
export const markRentReminder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, callId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const up = await db(context)
      .from("immo_rent_calls")
      .update({ last_reminder_on: parisToday() })
      .eq("id", data.callId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { ok: true };
  });

/** Calcule le compte rendu du mois pour un propriétaire, l'enregistre et renvoie les lignes pour le PDF. */
export const buildOwnerStatement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, owner: z.string().min(1).max(200), month: isoMonth }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const [properties, leases, calls, expenses] = await Promise.all(
      ["immo_properties", "immo_leases", "immo_rent_calls", "immo_property_expenses"].map((t) =>
        s.from(t).select("*").eq("company_id", data.companyId),
      ),
    );
    for (const r of [properties, leases, calls, expenses])
      if (r.error) throw new Error(r.error.message);
    const st = ownerStatement({
      owner: data.owner,
      month: data.month,
      properties: (properties.data ?? []) as Row[],
      leases: (leases.data ?? []) as Row[],
      calls: (calls.data ?? []) as Row[],
      expenses: (expenses.data ?? []) as Row[],
    });
    if (st.lines.length === 0) throw new Error("Aucun bien pour ce propriétaire");
    const up = await s.from("immo_owner_payouts").upsert(
      {
        company_id: data.companyId,
        owner_name: data.owner,
        period: monthStart(data.month),
        rents_collected: st.collected,
        fees_ttc: st.fees,
        expenses: st.expenses,
        net_amount: st.net,
      },
      { onConflict: "company_id,owner_name,period" },
    );
    if (up.error) throw new Error(up.error.message);
    const cm = await s
      .from("immo_owner_payouts")
      .select("comment")
      .eq("company_id", data.companyId)
      .eq("owner_name", data.owner)
      .eq("period", monthStart(data.month))
      .maybeSingle();
    return { ...st, comment: String((cm.data as { comment?: string } | null)?.comment ?? "") };
  });

export const markPayoutPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, payoutId: z.string().uuid(), paidOn: isoDay }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const up = await db(context)
      .from("immo_owner_payouts")
      .update({ paid_on: data.paidOn })
      .eq("id", data.payoutId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { ok: true };
  });

/** Applique la révision annuelle du loyer (IRL) et programme la suivante. */
export const applyRentRevision = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        leaseId: z.string().uuid(),
        newIndex: z.number().positive().max(1000),
        newQuarter: z.string().trim().min(2).max(20),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: l, error } = await s
      .from("immo_leases")
      .select("id,rent_hc,irl_value,next_revision_on,status")
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!l) throw new Error("Bail introuvable");
    if (!l.irl_value) throw new Error("Renseignez d'abord l'IRL de référence dans le bail");
    const rent = revisedRent(Number(l.rent_hc), Number(l.irl_value), data.newIndex);
    const next = addMonthsIso(String(l.next_revision_on ?? parisToday()), 12);
    const up = await s
      .from("immo_leases")
      .update({
        rent_hc: rent,
        irl_value: data.newIndex,
        irl_quarter: data.newQuarter,
        next_revision_on: next,
      })
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { rent, next };
  });

/** Restitue le dépôt de garantie, déduction faite des retenues justifiées. */
export const returnDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        leaseId: z.string().uuid(),
        retained: z.number().min(0).max(1_000_000),
        reason: z.string().trim().max(500).default(""),
        returnedOn: isoDay,
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const { data: l, error } = await s
      .from("immo_leases")
      .select("id,deposit,deposit_returned_on")
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!l) throw new Error("Bail introuvable");
    if (l.deposit_returned_on) throw new Error("Le dépôt a déjà été restitué");
    if (data.retained > Number(l.deposit))
      throw new Error("La retenue dépasse le dépôt de garantie");
    if (data.retained > 0 && !data.reason)
      throw new Error("Indiquez le motif de la retenue (justificatifs à joindre).");
    const returned = r2(Number(l.deposit) - data.retained);
    const up = await s
      .from("immo_leases")
      .update({
        deposit_returned: returned,
        deposit_retained: data.retained,
        deposit_retained_reason: data.reason,
        deposit_returned_on: data.returnedOn,
      })
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { returned };
  });

/** Fait signer un état des lieux par le locataire (signature à l'écran) : il est ensuite verrouillé. */
const sha256 = async (t: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
const maskEmail = (e: string) => e.replace(/^(.).*(@.*)$/, "$1•••$2");

/** Contrôle commun : chaque pièce a au moins 1 photo et est validée avant toute signature. */
async function assertRoomsReady(s: ImmoDb, companyId: string, inspectionId: string) {
  const r = await s
    .from("immo_inspection_rooms")
    .select("photo_paths,reviewed")
    .eq("company_id", companyId)
    .eq("inspection_id", inspectionId);
  const list = (r.data ?? []) as { photo_paths: string[]; reviewed: boolean }[];
  if (!list.length)
    throw new Error(
      "Faites d'abord le relevé pièce par pièce (photo obligatoire dans chaque pièce).",
    );
  if (list.some((x) => x.photo_paths.length < 1 || !x.reviewed))
    throw new Error("Chaque pièce doit avoir au moins 1 photo et être validée avant la signature.");
}

/** Envoie au locataire un code à 6 chiffres (valable 10 minutes) pour confirmer la signature de l'état des lieux. */
export const sendInspectionCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, inspectionId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const ins = await s
      .from("immo_inspections")
      .select("id,lease_id,signed_on,kind")
      .eq("id", data.inspectionId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!ins.data) throw new Error("État des lieux introuvable.");
    if (ins.data["signed_on"]) throw new Error("Cet état des lieux est déjà signé.");
    await assertRoomsReady(s, data.companyId, data.inspectionId);
    const lease = await s
      .from("immo_leases")
      .select("tenant_name,tenant_email")
      .eq("id", ins.data["lease_id"])
      .eq("company_id", data.companyId)
      .maybeSingle();
    const to = String(lease.data?.["tenant_email"] ?? "").trim();
    if (!to.includes("@"))
      throw new Error("Ajoutez l'e-mail du locataire sur son bail pour lui envoyer le code.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as ImmoDb;
    const recent = await svc
      .from("immo_inspection_codes")
      .select("created_at")
      .eq("inspection_id", data.inspectionId)
      .gte("created_at", new Date(Date.now() - 60_000).toISOString())
      .limit(1);
    if ((recent.data ?? []).length)
      throw new Error(
        "Un code vient d'être envoyé : patientez une minute avant d'en demander un autre.",
      );
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(
      6,
      "0",
    );
    await svc
      .from("immo_inspection_codes")
      .delete()
      .eq("inspection_id", data.inspectionId)
      .is("verified_at", null);
    const ins2 = await svc.from("immo_inspection_codes").insert({
      company_id: data.companyId,
      inspection_id: data.inspectionId,
      code_hash: await sha256(`${data.inspectionId}:${code}`),
      sent_to: to,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    if (ins2.error) throw new Error("Envoi impossible, réessayez.");
    const co = await s
      .from("companies")
      .select("name,email")
      .eq("id", data.companyId)
      .maybeSingle();
    const name = String(co.data?.["name"] ?? "Votre agence");
    const { sendEmail } = await import("./email.server");
    await sendEmail({
      to,
      subject: `Votre code de signature : ${code}`,
      text: `Bonjour,\n\nVotre code pour signer l'état des lieux ${String(ins.data["kind"] ?? "").toLowerCase()} est : ${code}\n\nIl est valable 10 minutes. Ne le communiquez qu'à la personne qui réalise l'état des lieux avec vous, et seulement si vous avez vérifié le document.\n\nCordialement,\n${name}`,
      fromName: name,
      ...(co.data?.["email"] ? { replyTo: String(co.data["email"]) } : {}),
    });
    return { sentTo: maskEmail(to) };
  });

/** Signature de l'état des lieux : dessin du locataire + code reçu par e-mail (5 essais maximum). */
export const signInspection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        inspectionId: z.string().uuid(),
        png: z.string().startsWith("data:image/png;base64,").max(390_000),
        code: z.string().regex(/^\d{6}$/, "Code à 6 chiffres"),
        consent: z.literal(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const own = await s
      .from("immo_inspections")
      .select("id,signed_on")
      .eq("id", data.inspectionId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!own.data) throw new Error("État des lieux introuvable.");
    if (own.data["signed_on"]) throw new Error("Cet état des lieux est déjà signé.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as ImmoDb;
    const c = await svc
      .from("immo_inspection_codes")
      .select("id,code_hash,sent_to,expires_at,attempts")
      .eq("inspection_id", data.inspectionId)
      .is("verified_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const row = c.data;
    if (!row) throw new Error("Demandez d'abord un code au locataire.");
    if (new Date(String(row["expires_at"])).getTime() < Date.now())
      throw new Error("Code expiré : demandez-en un nouveau.");
    if (Number(row["attempts"]) >= 5) throw new Error("Trop d'essais : demandez un nouveau code.");
    await svc
      .from("immo_inspection_codes")
      .update({ attempts: Number(row["attempts"]) + 1 })
      .eq("id", row["id"]);
    if ((await sha256(`${data.inspectionId}:${data.code}`)) !== String(row["code_hash"]))
      throw new Error(`Code incorrect (${4 - Number(row["attempts"])} essai(s) restant(s)).`);
    const up = await s
      .from("immo_inspections")
      .update({
        tenant_signature_png: data.png,
        signed_on: new Date().toISOString(),
        signed_method: "code_email",
        signed_to: maskEmail(String(row["sent_to"])),
      })
      .eq("id", data.inspectionId)
      .eq("company_id", data.companyId)
      .is("signed_on", null);
    if (up.error) throw new Error(up.error.message);
    await svc
      .from("immo_inspection_codes")
      .update({ verified_at: new Date().toISOString() })
      .eq("id", row["id"]);
    return { ok: true };
  });

/** Envoie au locataire un code à 6 chiffres (valable 10 minutes) pour confirmer la signature du bail. */
export const sendLeaseCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, leaseId: z.string().uuid() }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const lease = await s
      .from("immo_leases")
      .select("tenant_name,tenant_email,signed_on")
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!lease.data) throw new Error("Bail introuvable.");
    if (lease.data["signed_on"]) throw new Error("Ce bail est déjà signé.");
    const to = String(lease.data["tenant_email"] ?? "").trim();
    if (!to.includes("@"))
      throw new Error("Ajoutez l'e-mail du locataire sur son bail pour lui envoyer le code.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as ImmoDb;
    const recent = await svc
      .from("immo_lease_codes")
      .select("created_at")
      .eq("lease_id", data.leaseId)
      .gte("created_at", new Date(Date.now() - 60_000).toISOString())
      .limit(1);
    if ((recent.data ?? []).length)
      throw new Error(
        "Un code vient d'être envoyé : patientez une minute avant d'en demander un autre.",
      );
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(
      6,
      "0",
    );
    await svc
      .from("immo_lease_codes")
      .delete()
      .eq("lease_id", data.leaseId)
      .is("verified_at", null);
    const ins = await svc.from("immo_lease_codes").insert({
      company_id: data.companyId,
      lease_id: data.leaseId,
      code_hash: await sha256(`${data.leaseId}:${code}`),
      sent_to: to,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    if (ins.error) throw new Error("Envoi impossible, réessayez.");
    const co = await s
      .from("companies")
      .select("name,email")
      .eq("id", data.companyId)
      .maybeSingle();
    const name = String(co.data?.["name"] ?? "Votre agence");
    const { sendEmail } = await import("./email.server");
    await sendEmail({
      to,
      subject: `Votre code de signature du bail : ${code}`,
      text: `Bonjour,\n\nVotre code pour signer votre contrat de location est : ${code}\n\nIl est valable 10 minutes. Ne le communiquez qu'après avoir lu le contrat en entier.\n\nCordialement,\n${name}`,
      fromName: name,
      ...(co.data?.["email"] ? { replyTo: String(co.data["email"]) } : {}),
    });
    return { sentTo: maskEmail(to) };
  });

/** Signature du bail : dessin du locataire + code reçu par e-mail (5 essais maximum). */
export const signLease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        leaseId: z.string().uuid(),
        png: z.string().startsWith("data:image/png;base64,").max(390_000),
        code: z.string().regex(/^\d{6}$/, "Code à 6 chiffres"),
        consent: z.literal(true),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const own = await s
      .from("immo_leases")
      .select("id,signed_on")
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (!own.data) throw new Error("Bail introuvable.");
    if (own.data["signed_on"]) throw new Error("Ce bail est déjà signé.");
    const { admin } = await import("./team.server");
    const svc = (await admin()) as unknown as ImmoDb;
    const c = await svc
      .from("immo_lease_codes")
      .select("id,code_hash,sent_to,expires_at,attempts")
      .eq("lease_id", data.leaseId)
      .is("verified_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const row = c.data;
    if (!row) throw new Error("Demandez d'abord un code au locataire.");
    if (new Date(String(row["expires_at"])).getTime() < Date.now())
      throw new Error("Code expiré : demandez-en un nouveau.");
    if (Number(row["attempts"]) >= 5) throw new Error("Trop d'essais : demandez un nouveau code.");
    await svc
      .from("immo_lease_codes")
      .update({ attempts: Number(row["attempts"]) + 1 })
      .eq("id", row["id"]);
    if ((await sha256(`${data.leaseId}:${data.code}`)) !== String(row["code_hash"]))
      throw new Error(`Code incorrect (${4 - Number(row["attempts"])} essai(s) restant(s)).`);
    const when = new Date().toISOString();
    const up = await s
      .from("immo_leases")
      .update({
        tenant_signature_png: data.png,
        signed_on: when,
        signed_method: "code_email",
        signed_to: maskEmail(String(row["sent_to"])),
      })
      .eq("id", data.leaseId)
      .eq("company_id", data.companyId)
      .is("signed_on", null);
    if (up.error) throw new Error(up.error.message);
    await svc.from("immo_lease_codes").update({ verified_at: when }).eq("id", row["id"]);
    return { ok: true, signedOn: when, sentTo: maskEmail(String(row["sent_to"])) };
  });

/**
 * Régularisation annuelle des charges : compare les provisions appelées sur l'année aux charges réelles justifiées.
 * Solde en faveur du bailleur : ajouté à l'appel de loyer non encaissé le plus récent. Solde en faveur du locataire : à lui rembourser ou à déduire.
 */
export const regularizeCharges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        leaseId: z.string().uuid(),
        year: z.number().int().min(2000).max(2100),
        actual: z.number().min(0).max(1_000_000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const dup = await s
      .from("immo_charge_regularisations")
      .select("id")
      .eq("lease_id", data.leaseId)
      .eq("year", data.year)
      .maybeSingle();
    if (dup.data) throw new Error(`L'année ${data.year} a déjà été régularisée pour ce bail.`);
    const calls = await s
      .from("immo_rent_calls")
      .select("id,period,charges,recharges,amount_paid")
      .eq("company_id", data.companyId)
      .eq("lease_id", data.leaseId)
      .order("period", { ascending: false });
    if (calls.error) throw new Error(calls.error.message);
    const rows = (calls.data ?? []) as Row[];
    const provisions = r2(
      rows
        .filter((c) => String(c.period).startsWith(String(data.year)))
        .reduce((t, c) => t + Number(c.charges ?? 0), 0),
    );
    const balance = r2(data.actual - provisions);
    let applied: string | null = null;
    if (balance > 0) {
      const target = rows.find((c) => Number(c.amount_paid ?? 0) === 0);
      if (!target)
        throw new Error(
          "Générez d'abord l'appel de loyer du mois pour y ajouter le complément de charges.",
        );
      const up = await s
        .from("immo_rent_calls")
        .update({ recharges: r2(Number(target.recharges ?? 0) + balance) })
        .eq("id", target.id as string);
      if (up.error) throw new Error(up.error.message);
      applied = String(target.id);
    }
    const ins = await s.from("immo_charge_regularisations").insert({
      company_id: data.companyId,
      lease_id: data.leaseId,
      year: data.year,
      provisions,
      actual: data.actual,
      balance,
      applied_call_id: applied,
    });
    if (ins.error) throw new Error(ins.error.message);
    return { provisions, balance, applied: applied !== null };
  });

/** Jour du mois où les appels de loyer du mois suivant sont créés automatiquement (26 par défaut). */
export const getRentCallDay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const r = await db(context)
      .from("immo_settings")
      .select("rent_call_day")
      .eq("company_id", data.companyId)
      .maybeSingle();
    if (r.error) throw new Error(r.error.message);
    return { day: Number((r.data as { rent_call_day?: number } | null)?.rent_call_day ?? 26) };
  });

export const saveRentCallDay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z.object({ companyId: company, day: z.number().int().min(1).max(28) }).parse(v),
  )
  .handler(async ({ data, context }) => {
    const r = await db(context).from("immo_settings").upsert(
      {
        company_id: data.companyId,
        rent_call_day: data.day,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "company_id" },
    );
    if (r.error) throw new Error(r.error.message);
    return { day: data.day };
  });

type Tx = { id: string; booked_on: string; label: string; amount_ttc: number; created_at: string };

async function loadMatchData(s: ImmoDb, companyId: string) {
  const since = addMonthsIso(parisToday(), -3);
  const [tx, calls, leases, handled] = await Promise.all([
    s
      .from("bank_transactions")
      .select("id,booked_on,label,amount_ttc,created_at")
      .eq("company_id", companyId)
      .gte("booked_on", since)
      .order("booked_on", { ascending: false })
      .limit(2000),
    s
      .from("immo_rent_calls")
      .select("id,lease_id,period,amount_due,amount_paid")
      .eq("company_id", companyId),
    s.from("immo_leases").select("id,tenant_name").eq("company_id", companyId),
    s.from("immo_rent_matches").select("transaction_id").eq("company_id", companyId),
  ]);
  for (const r of [tx, calls, leases, handled]) if (r.error) throw new Error(r.error.message);
  return {
    transactions: (tx.data ?? []) as unknown as Tx[],
    calls: (calls.data ?? []) as never[],
    leases: (leases.data ?? []) as never[],
    handled: new Set(
      ((handled.data ?? []) as { transaction_id: string }[]).map((h) => h.transaction_id),
    ),
  };
}

/** Virements de loyer reçus sur le relevé bancaire et appel de loyer correspondant, à valider. */
export const listRentMatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ companyId: company }).parse(v))
  .handler(async ({ data, context }) => {
    const d = await loadMatchData(db(context), data.companyId);
    const last = d.transactions.reduce((m, t) => (t.created_at > m ? t.created_at : m), "");
    return {
      proposals: matchRentTransactions({
        transactions: d.transactions,
        calls: d.calls,
        leases: d.leases,
        handledTransactionIds: d.handled,
      }),
      lastImport: last || null,
    };
  });

export const confirmRentMatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        transactionId: z.string().uuid(),
        callId: z.string().uuid().nullable(),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const dup = await s
      .from("immo_rent_matches")
      .select("id")
      .eq("transaction_id", data.transactionId)
      .maybeSingle();
    if (dup.data) throw new Error("Ce virement est déjà traité.");
    if (!data.callId) {
      const ig = await s
        .from("immo_rent_matches")
        .insert({ company_id: data.companyId, transaction_id: data.transactionId, amount: 0 });
      if (ig.error) throw new Error(ig.error.message);
      return { ignored: true as const };
    }
    const [tx, call] = await Promise.all([
      s
        .from("bank_transactions")
        .select("id,booked_on,amount_ttc")
        .eq("id", data.transactionId)
        .eq("company_id", data.companyId)
        .maybeSingle(),
      s
        .from("immo_rent_calls")
        .select("id,amount_due,amount_paid")
        .eq("id", data.callId)
        .eq("company_id", data.companyId)
        .maybeSingle(),
    ]);
    if (!tx.data || !call.data) throw new Error("Virement ou appel de loyer introuvable.");
    const left = r2(Number(call.data.amount_due) - Number(call.data.amount_paid));
    const amount = Math.min(Number(tx.data.amount_ttc), left);
    if (!(amount > 0)) throw new Error("Cet appel de loyer est déjà soldé.");
    const ins = await s.from("immo_rent_matches").insert({
      company_id: data.companyId,
      transaction_id: data.transactionId,
      call_id: data.callId,
      amount,
    });
    if (ins.error) throw new Error(ins.error.message);
    const up = await s
      .from("immo_rent_calls")
      .update({
        amount_paid: r2(Number(call.data.amount_paid) + amount),
        paid_on: String(tx.data.booked_on),
      })
      .eq("id", data.callId)
      .eq("company_id", data.companyId);
    if (up.error) throw new Error(up.error.message);
    return { ignored: false as const, amount };
  });

/** Envoie par e-mail le reçu / la quittance PDF d'un loyer (au nom de l'agence, réponse à l'adresse de l'agence). */
export const sendRentReceiptEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) =>
    z
      .object({
        companyId: company,
        callId: z.string().uuid(),
        to: z.string().email().max(200),
        fileName: z.string().min(1).max(120),
        full: z.boolean(),
        pdf: z.string().min(100).max(3_000_000),
      })
      .parse(v),
  )
  .handler(async ({ data, context }) => {
    const s = db(context);
    const [call, co] = await Promise.all([
      s
        .from("immo_rent_calls")
        .select("id,period,lease_id")
        .eq("id", data.callId)
        .eq("company_id", data.companyId)
        .maybeSingle(),
      s.from("companies").select("name,email").eq("id", data.companyId).maybeSingle(),
    ]);
    if (!call.data) throw new Error("Appel de loyer introuvable.");
    const name = String((co.data as Record<string, unknown> | null)?.["name"] ?? "Votre agence");
    const replyTo = String((co.data as Record<string, unknown> | null)?.["email"] ?? "");
    const month = new Date(
      `${String(call.data["period"]).slice(0, 7)}-01T12:00:00Z`,
    ).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
    const kind = data.full ? "quittance de loyer" : "reçu de paiement";
    const { sendEmail } = await import("./email.server");
    await sendEmail({
      to: data.to,
      subject: `Votre ${kind} — ${month}`,
      text: `Bonjour,\n\nVeuillez trouver ci-joint votre ${kind} pour ${month}.\n\nCordialement,\n${name}`,
      fromName: name,
      ...(replyTo ? { replyTo } : {}),
      attachments: [{ filename: data.fileName, content: data.pdf }],
    });
    return { sentTo: data.to.replace(/^(.).*(@.*)$/, "$1•••$2") };
  });
