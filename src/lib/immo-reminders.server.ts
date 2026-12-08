import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email.server";
import { dueDate, matchRentTransactions } from "./immo-rental";

type Lease = {
  id: string;
  company_id: string;
  property_id: string;
  tenant_name: string;
  tenant_email: string;
  payment_day: number;
};
type Call = {
  id: string;
  lease_id: string;
  company_id: string;
  period: string;
  amount_due: number;
  amount_paid: number;
  last_reminder_on: string | null;
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const monthName = (p: string) =>
  new Date(`${p.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * Relance aimable automatique : 5 jours après l'échéance, puis au plus une fois tous les 10 jours (3 relances maximum par mois de loyer
 * via le délai). Seuls les baux dont le locataire a un e-mail et dont les relances automatiques sont activées sont concernés.
 */
export async function sendAutoReminders(db: SupabaseClient, today: string): Promise<number> {
  const leases = await db
    .from("immo_leases")
    .select("id,company_id,property_id,tenant_name,tenant_email,payment_day")
    .eq("auto_reminders", true)
    .neq("status", "Terminé")
    .neq("tenant_email", "")
    .limit(5000);
  if (leases.error || !leases.data?.length) return 0;
  const byLease = new Map((leases.data as Lease[]).map((l) => [l.id, l]));
  const calls = await db
    .from("immo_rent_calls")
    .select("id,lease_id,company_id,period,amount_due,amount_paid,last_reminder_on")
    .in("lease_id", [...byLease.keys()])
    .lte("period", today)
    .limit(20000);
  if (calls.error) return 0;
  const todo = (calls.data as Call[])
    .filter((c) => Number(c.amount_due) - Number(c.amount_paid) > 0.004)
    .filter((c) => {
      const l = byLease.get(c.lease_id)!;
      if (today < addDays(dueDate(c.period, l.payment_day), 5)) return false;
      return !c.last_reminder_on || c.last_reminder_on <= addDays(today, -10);
    })
    .slice(0, 100);
  if (!todo.length) return 0;
  // Pas de relance « dans le vide » : sans relevé bancaire récent on ne peut pas savoir si le loyer est payé, et un virement
  // repéré mais pas encore validé suffit à suspendre la relance.
  const cids = [...new Set(todo.map((c) => c.company_id))];
  const since = addDays(today, -90);
  const [tx, handled] = await Promise.all([
    db
      .from("bank_transactions")
      .select("id,company_id,booked_on,label,amount_ttc,created_at")
      .in("company_id", cids)
      .gte("booked_on", since)
      .limit(20000),
    db.from("immo_rent_matches").select("transaction_id").in("company_id", cids),
  ]);
  const txs = (tx.data ?? []) as {
    id: string;
    company_id: string;
    booked_on: string;
    label: string;
    amount_ttc: number;
    created_at: string;
  }[];
  const handledIds = new Set(
    ((handled.data ?? []) as { transaction_id: string }[]).map((h) => h.transaction_id),
  );
  const fresh = new Set<string>();
  const pending = new Set<string>();
  for (const cid of cids) {
    const mine = txs.filter((t) => t.company_id === cid);
    if (mine.some((t) => t.created_at.slice(0, 10) >= addDays(today, -3))) fresh.add(cid);
    for (const p of matchRentTransactions({
      transactions: mine,
      calls: todo.filter((c) => c.company_id === cid),
      leases: [...byLease.values()].filter((l) => l.company_id === cid),
      handledTransactionIds: handledIds,
    }))
      pending.add(p.callId);
  }
  const toSend = todo.filter((c) => fresh.has(c.company_id) && !pending.has(c.id));
  if (!toSend.length) return 0;
  const companies = await db
    .from("companies")
    .select("id,name,email,phone")
    .in("id", [...new Set(toSend.map((c) => c.company_id))]);
  const co = new Map(
    ((companies.data ?? []) as { id: string; name: string; email: string; phone: string }[]).map(
      (c) => [c.id, c],
    ),
  );
  let sent = 0;
  for (const c of toSend) {
    const l = byLease.get(c.lease_id)!;
    const agency = co.get(c.company_id);
    const left = Number(c.amount_due) - Number(c.amount_paid);
    try {
      await sendEmail({
        to: l.tenant_email,
        subject: `Rappel aimable : loyer de ${monthName(c.period)}`,
        fromName: agency?.name,
        replyTo: agency?.email || undefined,
        text: `Bonjour ${l.tenant_name},\n\nSauf erreur de notre part, le loyer de ${monthName(c.period)} n'est pas encore réglé : il reste ${eur(left)} à payer.\n\nSi vous avez déjà effectué le paiement, merci de ne pas tenir compte de ce message. En cas de difficulté, contactez-nous : nous sommes là pour trouver une solution.\n\nCordialement,\n${agency?.name ?? "Votre agence"}${agency?.phone ? `\n${agency.phone}` : ""}`,
      });
      await db.from("immo_rent_calls").update({ last_reminder_on: today }).eq("id", c.id);
      sent++;
    } catch {
      /* e-mail non configuré ou refusé : on réessaiera au prochain passage */
    }
  }
  return sent;
}
