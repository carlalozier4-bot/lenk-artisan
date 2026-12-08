type SDb = import("@supabase/supabase-js").SupabaseClient;
export const OWNER_DOC_KINDS = ["bail_signe", "edl_signe", "assurance"];

async function ownerPropertyIds(db: SDb, companyId: string, owner: string) {
  const { data } = await db
    .from("immo_properties")
    .select("id")
    .eq("company_id", companyId)
    .eq("owner_name", owner);
  return ((data ?? []) as { id: string }[]).map((p) => p.id);
}

/** Le propriétaire accepte ou refuse un devis de l'un de ses biens. */
export async function decideQuote(
  db: SDb,
  companyId: string,
  owner: string,
  data: { ticketId: string; decision: "accepte" | "refuse"; comment?: string | undefined },
) {
  const ids = await ownerPropertyIds(db, companyId, owner);
  const { data: t } = await db
    .from("immo_tickets")
    .select("id,subject,property_id,expense_id,quote_amount,quote_label,owner_decision")
    .eq("company_id", companyId)
    .eq("id", data.ticketId)
    .maybeSingle();
  const tk = t as {
    id: string;
    subject: string;
    property_id: string | null;
    expense_id: string | null;
    quote_amount: number | null;
    quote_label: string;
    owner_decision: string;
  } | null;
  if (!tk || !tk.property_id || !ids.includes(tk.property_id))
    throw new Error("Devis introuvable.");
  if (tk.owner_decision !== "en_attente") throw new Error("Ce devis a déjà reçu une réponse.");
  const up = await db
    .from("immo_tickets")
    .update({
      owner_decision: data.decision,
      owner_comment: data.comment ?? "",
      owner_decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", tk.id)
    .eq("owner_decision", "en_attente");
  if (up.error) throw new Error("Réponse non enregistrée, réessayez.");
  if (data.decision === "accepte" && tk.expense_id && tk.quote_amount) {
    await db
      .from("immo_property_expenses")
      .update({
        amount: tk.quote_amount,
        label: `${tk.subject} : ${tk.quote_label}`.slice(0, 200),
      })
      .eq("company_id", companyId)
      .eq("id", tk.expense_id);
  }
  await db.from("owner_alerts").upsert(
    {
      company_id: companyId,
      kind: "immo_devis",
      ref_id: tk.id,
      level: data.decision,
      title: `Devis ${data.decision === "accepte" ? "accepté" : "refusé"} par ${owner}`,
      message: `${tk.subject} : ${tk.quote_label} (${tk.quote_amount} €)${data.comment ? ` — ${data.comment}` : ""}`,
    },
    { onConflict: "kind,ref_id,level", ignoreDuplicates: true },
  );
  return { ok: true };
}

/** Lien de téléchargement (5 min) d'un document réservé aux biens du propriétaire. */
export async function ownerDocUrl(db: SDb, companyId: string, owner: string, data: { id: string }) {
  const ids = await ownerPropertyIds(db, companyId, owner);
  const { data: leases } = await db
    .from("immo_leases")
    .select("id")
    .eq("company_id", companyId)
    .in("property_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  const leaseIds = ((leases ?? []) as { id: string }[]).map((l) => l.id);
  const { data: d } = await db
    .from("immo_documents")
    .select("storage_path,lease_id,kind")
    .eq("company_id", companyId)
    .eq("id", data.id)
    .maybeSingle();
  const doc = d as { storage_path: string; lease_id: string | null; kind: string } | null;
  if (
    !doc ||
    !doc.lease_id ||
    !leaseIds.includes(doc.lease_id) ||
    !OWNER_DOC_KINDS.includes(doc.kind)
  )
    throw new Error("Document introuvable.");
  const u = await db.storage.from("immo-docs").createSignedUrl(doc.storage_path, 300);
  if (!u.data?.signedUrl) throw new Error("Document indisponible.");
  return { url: u.data.signedUrl };
}
