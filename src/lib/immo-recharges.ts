import type { SupabaseClient } from "@supabase/supabase-js";

type Exp = { id: string; property_id: string; amount: number };
type Lease = { id: string; property_id: string };
type Call = { id: string; lease_id: string; recharges: number };

/**
 * Rattache les dépenses « récupérables sur le locataire » non encore refacturées au dernier appel de loyer
 * non encaissé du bail en cours sur ce bien. Le montant s'ajoute à « recharges » (donc au total appelé
 * et à la quittance). Sans appel disponible, la dépense attend : elle est reprise à la génération suivante.
 */
export async function attachRecoverableExpenses(
  db: SupabaseClient,
  companyId?: string,
): Promise<number> {
  let q = db
    .from("immo_property_expenses")
    .select("id,company_id,property_id,amount")
    .eq("recoverable", true)
    .is("billed_call_id", null)
    .limit(5000);
  if (companyId) q = q.eq("company_id", companyId);
  const exp = await q;
  if (exp.error || !exp.data?.length) return 0;
  const props = [...new Set((exp.data as Exp[]).map((e) => String(e.property_id)))];
  const leases = await db
    .from("immo_leases")
    .select("id,property_id,status")
    .in("property_id", props)
    .neq("status", "Terminé");
  if (leases.error || !leases.data?.length) return 0;
  const leaseOf = new Map(
    (leases.data as Lease[]).map((l) => [String(l.property_id), String(l.id)]),
  );
  const calls = await db
    .from("immo_rent_calls")
    .select("id,lease_id,period,recharges,amount_paid")
    .in("lease_id", [...leaseOf.values()])
    .eq("amount_paid", 0)
    .order("period", { ascending: false });
  if (calls.error || !calls.data?.length) return 0;
  const callOf = new Map<string, Call>();
  for (const c of calls.data as Call[])
    if (!callOf.has(String(c.lease_id))) callOf.set(String(c.lease_id), c);
  const add = new Map<string, number>();
  const ids = new Map<string, string[]>();
  for (const e of exp.data as Exp[]) {
    const lease = leaseOf.get(String(e.property_id));
    const call = lease ? callOf.get(lease) : undefined;
    if (!call) continue;
    const id = String(call.id);
    add.set(id, (add.get(id) ?? 0) + Number(e.amount));
    ids.set(id, [...(ids.get(id) ?? []), String(e.id)]);
  }
  let n = 0;
  for (const [callId, sum] of add) {
    const call = (calls.data as Call[]).find((c) => String(c.id) === callId)!;
    const up = await db
      .from("immo_rent_calls")
      .update({ recharges: Math.round((Number(call.recharges) + sum) * 100) / 100 })
      .eq("id", callId);
    if (up.error) continue;
    const mark = await db
      .from("immo_property_expenses")
      .update({ billed_call_id: callId })
      .in("id", ids.get(callId)!);
    if (!mark.error) n += ids.get(callId)!.length;
  }
  return n;
}
