import { sendEmail, siteOrigin } from "@/lib/email.server";
import {
  frDate,
  goalSentence,
  monthKey,
  monthPoint,
  nowActions,
  type ArtRow,
  type Monthly,
  type ProductOverview,
} from "@/lib/artisan";
import { friendlyArtError, readArtSettings, type ArtDb } from "@/lib/artisan-persist";
import { buildArtInvoicePdf } from "@/lib/artisan-pdf";
import { eur } from "@/lib/fmt";

/**
 * E-mails du module Artisans : facture à la cliente (reprend traiterFacture_ du script),
 * alerte de nouvelle réservation (doPost / nouvellePrecommande) et résumé du matin (envoyerResume).
 */

type Company = {
  id: string;
  name: string;
  address: string;
  siret: string;
  email: string;
  phone: string;
  owner_id: string;
  sender_name?: string;
  reply_to_email?: string;
};

async function companyOf(db: ArtDb, companyId: string): Promise<Company> {
  const { data, error } = await db
    .from("companies")
    .select("id,name,address,siret,email,phone,owner_id,sender_name,reply_to_email")
    .eq("id", companyId)
    .single();
  if (error || !data) throw new Error("Entreprise introuvable.");
  return data as Company;
}

/** Adresse où prévenir l'artisane : réglage « être prévenue », sinon e-mail de l'entreprise, sinon du compte. */
export async function ownerEmail(
  db: ArtDb & { auth?: unknown },
  companyId: string,
  notify: string,
): Promise<string> {
  if (notify.includes("@")) return notify;
  const c = await companyOf(db, companyId);
  if (c.email.includes("@")) return c.email;
  const auth = (
    db as {
      auth?: {
        admin?: {
          getUserById: (id: string) => Promise<{ data: { user: { email?: string } | null } }>;
        };
      };
    }
  ).auth;
  const u = auth?.admin ? await auth.admin.getUserById(c.owner_id) : null;
  return u?.data.user?.email ?? "";
}

/** Crée la facture PDF d'une commande payée et l'envoie à la cliente ; note la date d'envoi. */
export async function sendArtInvoice(db: ArtDb, companyId: string, orderId: string) {
  const { data: order, error } = await db
    .from("art_orders")
    .select("*")
    .eq("company_id", companyId)
    .eq("id", orderId)
    .single();
  if (error || !order)
    throw new Error(friendlyArtError(error ?? { message: "Commande introuvable." }));
  const o = order as ArtRow;
  if (!o.invoice_number)
    throw new Error(`${String(o.ref)} n'est pas encore payée : mettez « Payé » dans Paiement.`);
  const [settings, company, product, customer] = await Promise.all([
    readArtSettings(db, companyId),
    companyOf(db, companyId),
    o.product_id
      ? db.from("art_products").select("*").eq("id", o.product_id).maybeSingle()
      : { data: null },
    o.customer_id
      ? db.from("art_customers").select("*").eq("id", o.customer_id).maybeSingle()
      : { data: null },
  ]);
  const c = (customer as { data: ArtRow | null }).data;
  const email = String(c?.email ?? "");
  if (!email.includes("@"))
    throw new Error(`Pas d'e-mail pour la cliente de ${String(o.ref)} : ajoutez-le dans Clientes.`);
  const bytes = await buildArtInvoicePdf({
    company: { ...company, owner_name: company.sender_name ?? "" },
    settings,
    order: o,
    product: (product as { data: ArtRow | null }).data ?? undefined,
    customer: c ?? undefined,
  });
  const marque = settings.trade_name || company.name;
  await sendEmail({
    to: email,
    fromName: marque,
    replyTo: company.reply_to_email || company.email || undefined,
    subject: `${marque} · ta facture ${String(o.invoice_number)}`,
    text:
      `Bonjour ${String(c?.first_name ?? "")},\n\n` +
      `Merci pour ta commande ! Tu trouveras ta facture ${String(o.invoice_number)} en pièce jointe.\n\n` +
      `Ta création est préparée avec soin, je te préviens dès qu'elle part.\n\nÀ très vite,\n${marque}`,
    attachments: [
      {
        filename: `Facture ${String(o.invoice_number)}.pdf`,
        content: Buffer.from(bytes).toString("base64"),
      },
    ],
  });
  await db
    .from("art_orders")
    .update({ invoice_sent_on: new Date().toISOString().slice(0, 10) })
    .eq("company_id", companyId)
    .eq("id", orderId);
  return { invoice: String(o.invoice_number), email };
}

/** Prévient l'artisane d'une précommande, d'une inscription en liste d'attente ou d'une demande de devis. */
export async function notifyArtSubmission(
  db: ArtDb,
  companyId: string,
  kind: string,
  p: Record<string, unknown>,
  productName: string,
) {
  const settings = await readArtSettings(db, companyId);
  const to = await ownerEmail(db, companyId, settings.notify_email);
  if (!to) return;
  const marque = settings.trade_name || "Ta boutique";
  const line = (k: string, v: unknown) => (v ? `${k} : ${String(v)}\n` : "");
  const body =
    kind === "devis"
      ? `Nouvelle demande de devis\n\n${line("Demande", p["demande"])}${line("Occasion", p["occasion"])}${line("Date souhaitée", p["date"])}${line("Pièces", p["pieces"])}${line("Idée", p["idee"])}${line("Budget", p["budget"])}${line("Prénom", p["prenom"])}${line("E-mail", p["email"])}`
      : `${kind}\n\n${line("Produit", productName)}${kind === "Précommande" ? line("Quantité", p["quantite"] ?? 1) : ""}${line("Accessoires", Array.isArray(p["options"]) ? (p["options"] as unknown[]).join(", ") : "")}${line("Prénom", p["prenom"])}${line("E-mail", p["email"])}${line("Pour", p["pour"])}${line("Message", p["message"])}`;
  await sendEmail({
    to,
    subject: `${marque} : ${kind === "devis" ? "demande de devis" : `${kind} ${productName}`}`,
    text: `${body}\nOuvrir le logiciel : ${siteOrigin()}/reservations-site`,
  });
}

/** Résumé du matin : objectif, chiffres du mois, liste « À faire maintenant ». */
export async function sendArtMorningSummary(db: ArtDb, companyId: string) {
  const settings = await readArtSettings(db, companyId);
  const to = await ownerEmail(db, companyId, settings.notify_email);
  if (!to) return false;
  const company = await companyOf(db, companyId);
  const all = async (t: string) =>
    ((await db.from(t).select("*").eq("company_id", companyId)).data ?? []) as ArtRow[];
  const [monthly, products, materials, orders, posts, followers, tasks, reservations, quotes] =
    await Promise.all([
      all("art_monthly"),
      all("art_product_overview"),
      all("art_material_stock"),
      all("art_orders"),
      all("art_posts"),
      all("art_followers"),
      all("art_tasks"),
      all("art_reservations"),
      all("art_quote_requests"),
    ]);
  const key = monthKey(new Date());
  const m = monthPoint(monthly as unknown as Monthly[], key);
  const prods = products as ProductOverview[];
  const avg = prods.filter((p) => p.net_margin !== null && p.on_sale !== false);
  const avgNet = avg.length ? avg.reduce((a, p) => a + Number(p.net_margin), 0) / avg.length : 0;
  const actions = nowActions({
    settings,
    hasSiret: Boolean(company.siret),
    hasAddress: Boolean(company.address),
    orders,
    products: prods,
    materials,
    posts,
    followers,
    tasks,
    reservations,
    quotes,
    urssaf: monthly as never,
  });
  const date = new Date().toLocaleDateString("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
  });
  const marque = settings.trade_name || company.name;
  await sendEmail({
    to,
    subject: `${marque} · ton point du ${date}`,
    text:
      `${goalSentence(m.net, settings.monthly_net_goal, avgNet)}\n\n` +
      `CE MOIS-CI\nCA encaissé : ${eur(m.revenue)}\nCommandes : ${m.orders}\nExemplaires vendus : ${m.units}\n` +
      `Dépenses : ${eur(m.expenses)}\nURSSAF estimée : ${eur(m.urssaf)}\nRésultat net : ${eur(m.net)}\n\n` +
      `À FAIRE\n${actions.length ? actions.map((a) => `• ${a}`).join("\n") : "Rien d'urgent."}\n\n` +
      `Ouvrir le logiciel : ${siteOrigin()}/app`,
  });
  return true;
}

export const artToday = () => frDate(new Date().toISOString());

/** Envoie un devis ou une facture libre (PDF joint) à la cliente et note la date d'envoi. Un devis brouillon passe en « Envoyé ». */
export async function sendArtDocument(db: ArtDb, companyId: string, documentId: string) {
  const { data: doc, error } = await db.from("art_documents").select("*").eq("company_id", companyId).eq("id", documentId).single();
  if (error || !doc) throw new Error("Document introuvable.");
  const dd = doc as ArtRow;
  if (dd.kind === "Facture" && !dd.ref) throw new Error("Émettez d'abord la facture.");
  const [settings, company, customer] = await Promise.all([
    readArtSettings(db, companyId),
    companyOf(db, companyId),
    dd.customer_id ? db.from("art_customers").select("*").eq("id", dd.customer_id).maybeSingle() : { data: null },
  ]);
  const c = (customer as { data: ArtRow | null }).data;
  const email = String(c?.email ?? "");
  if (!email.includes("@")) throw new Error("Pas d'e-mail pour cette cliente : ajoutez-le dans Clientes.");
  const { buildArtDocumentPdf } = await import("@/lib/artisan-pdf");
  const bytes = await buildArtDocumentPdf({ company: { ...company, owner_name: company.sender_name ?? "" }, settings, doc: dd, customer: c ?? undefined });
  const marque = settings.trade_name || company.name;
  const quote = dd.kind === "Devis";
  await sendEmail({
    to: email,
    fromName: marque,
    replyTo: company.reply_to_email || company.email || undefined,
    subject: `${marque} · ${quote ? "votre devis" : "votre facture"} ${String(dd.ref)}`,
    text: `Bonjour ${String(c?.first_name ?? "")},\n\n${quote ? `Voici votre devis ${String(dd.ref)}, valable jusqu'au ${frDate(dd.valid_until)}. Pour l'accepter, répondez simplement à cet e-mail.` : `Voici votre facture ${String(dd.ref)}.`}\nLe document est en pièce jointe.\n\nÀ très vite,\n${marque}`,
    attachments: [{ filename: `${quote ? "Devis" : "Facture"} ${String(dd.ref)}.pdf`, content: Buffer.from(bytes).toString("base64") }],
  });
  await db.from("art_documents").update({ sent_on: new Date().toISOString().slice(0, 10), ...(quote && dd.status === "Brouillon" ? { status: "Envoyé" } : {}) }).eq("company_id", companyId).eq("id", documentId);
  return { ref: String(dd.ref), email };
}

/** PDF d'un devis / d'une facture (téléchargement). */
export async function artDocumentPdfBytes(db: ArtDb, companyId: string, documentId: string) {
  const { data: doc } = await db.from("art_documents").select("*").eq("company_id", companyId).eq("id", documentId).single();
  if (!doc) throw new Error("Document introuvable.");
  const dd = doc as ArtRow;
  const [settings, company, customer] = await Promise.all([
    readArtSettings(db, companyId),
    companyOf(db, companyId),
    dd.customer_id ? db.from("art_customers").select("*").eq("id", dd.customer_id).maybeSingle() : { data: null },
  ]);
  const { buildArtDocumentPdf } = await import("@/lib/artisan-pdf");
  const bytes = await buildArtDocumentPdf({ company: { ...company, owner_name: company.sender_name ?? "" }, settings, doc: dd, customer: (customer as { data: ArtRow | null }).data ?? undefined });
  return { name: `${String(dd.kind)} ${String(dd.ref || "brouillon")}.pdf`, base64: Buffer.from(bytes).toString("base64") };
}
