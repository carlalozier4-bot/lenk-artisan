import type { SupabaseClient } from "@supabase/supabase-js";
import { applyPurchase } from "./stock-purchases";

const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
async function movementKey(ref: string, index: number) { const { createHash } = await import("node:crypto"); const h = createHash("sha256").update(`${ref}:${index}`).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`; }

export type IntakeLine = { designation: string; quantity: number; unit: string; unitPriceHt: number; trade: string; reference?: string };
/** Entre en stock les lignes d'une facture : retrouve l'article par son nom (sinon le crée dans le bon corps de métier), enregistre le mouvement (clé idempotente) et garde l'historique d'achat sur la fiche. */
export async function intakeStock(db: SupabaseClient, o: { companyId: string; lines: IntakeLine[]; supplier: string; invoiceNumber: string; day: string; ref: string; expenseId: string; documentPath: string | null; fileName: string; source: "ia" | "manuel" }) {
  const inv = await db.from("inventory").select("id,name,details").eq("company_id", o.companyId).limit(5000);
  if (inv.error) throw new Error(inv.error.message);
  const byName = new Map((inv.data ?? []).map((r: { id: string; name: string }) => [norm(r.name), r.id]));
  const detailsOf = new Map<string, unknown>((inv.data ?? []).map((r: { id: string; details: unknown }) => [r.id, r.details]));
  let created = 0, entered = 0;
  for (let i = 0; i < o.lines.length; i++) {
    const l = o.lines[i]!; if (!(l.quantity > 0)) continue;
    let id = byName.get(norm(l.designation));
    if (!id) {
      const c = await db.from("inventory").insert({ company_id: o.companyId, name: l.designation, category: l.trade, quantity: 0, details: { unit: l.unit, lastUnitPriceHt: l.unitPriceHt, lastSupplier: o.supplier } }).select("id").single();
      if (c.error) throw new Error(c.error.message);
      id = (c.data as { id: string }).id; byName.set(norm(l.designation), id); detailsOf.set(id, { unit: l.unit, lastUnitPriceHt: l.unitPriceHt, lastSupplier: o.supplier }); created++;
    }
    const m = await db.rpc("record_stock_movement", { _company: o.companyId, _inventory: id, _project: null, _quantity: l.quantity, _key: await movementKey(o.ref, i), _notes: `Achat : ${o.supplier || "fournisseur"}${o.invoiceNumber ? ` · facture ${o.invoiceNumber}` : ""}` } as never);
    if (m.error) throw new Error(m.error.message);
    const merged = applyPurchase(detailsOf.get(id), { id: `${o.ref}:${i}`, date: o.day, supplier: o.supplier, invoiceNumber: o.invoiceNumber, designation: l.designation, quantity: l.quantity, unit: l.unit, unitPriceHt: l.unitPriceHt, expenseId: o.expenseId, documentPath: o.documentPath, fileName: o.fileName, source: o.source, ...(l.reference ? { reference: l.reference } : {}) });
    detailsOf.set(id, merged);
    const up = await db.from("inventory").update({ details: merged }).eq("company_id", o.companyId).eq("id", id);
    if (up.error) throw new Error(up.error.message);
    entered++;
  }
  return { entered, created };
}
