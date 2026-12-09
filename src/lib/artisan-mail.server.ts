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
  if (dd.kind !== "Devis" && !dd.ref) throw new Error(dd.kind === "Avoir" ? "Émettez d'abord l'avoir." : "Émettez d'abord la facture.");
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
  const credit = dd.kind === "Avoir";
  await sendEmail({
    to: email,
    fromName: marque,
    replyTo: company.reply_to_email || company.email || undefined,
    subject: `${marque} · ${quote ? "votre devis" : credit ? "votre avoir" : "votre facture"} ${String(dd.ref)}`,
    text: `Bonjour ${String(c?.first_name ?? "")},\n\n${quote ? `Voici votre devis ${String(dd.ref)}, valable jusqu'au ${frDate(dd.valid_until)}. Pour l'accepter, répondez simplement à cet e-mail.` : credit ? `Voici votre avoir ${String(dd.ref)} (${String(dd.notes ?? "")}).` : `Voici votre facture ${String(dd.ref)}.`}\nLe document est en pièce jointe.\n\nÀ très vite,\n${marque}`,
    attachments: [{ filename: `${quote ? "Devis" : credit ? "Avoir" : "Facture"} ${String(dd.ref)}.pdf`, content: Buffer.from(bytes).toString("base64") }],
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

/**
 * Relances automatiques (tous les matins) : devis « Envoyé » sans réponse après N jours (7 par défaut),
 * factures « Émise » non payées après N jours (15 par défaut). Deux relances au plus, espacées du même délai.
 */
export async function sendArtReminders(db: ArtDb, companyId: string): Promise<number> {
  const { data: st } = await db
    .from("art_settings")
    .select("auto_reminders,quote_reminder_days,invoice_reminder_days")
    .eq("company_id", companyId)
    .maybeSingle();
  const cfg = (st ?? {}) as { auto_reminders?: boolean; quote_reminder_days?: number; invoice_reminder_days?: number };
  if (cfg.auto_reminders === false) return 0;
  const today = new Date();
  const ago = (days: number) => new Date(today.getTime() - days * 864e5).toISOString().slice(0, 10);
  const { data: docs } = await db
    .from("art_documents")
    .select("*")
    .eq("company_id", companyId)
    .in("status", ["Envoyé", "Émise"])
    .lt("reminder_count", 2)
    .limit(200);
  const [settings, company] = await Promise.all([readArtSettings(db, companyId), companyOf(db, companyId)]);
  const marque = settings.trade_name || company.name;
  let sent = 0;
  for (const d of (docs ?? []) as ArtRow[]) {
    const quote = d.kind === "Devis" && d.status === "Envoyé";
    const invoice = d.kind === "Facture" && d.status === "Émise";
    if (!quote && !invoice) continue;
    const days = quote ? Number(cfg.quote_reminder_days ?? 7) : Number(cfg.invoice_reminder_days ?? 15);
    const since = String(d.last_reminder_on ?? d.sent_on ?? d.issued_on ?? "");
    if (!since || since > ago(days)) continue;
    if (quote && d.valid_until && String(d.valid_until) < today.toISOString().slice(0, 10)) continue;
    const { data: c } = d.customer_id
      ? await db.from("art_customers").select("first_name,email").eq("id", d.customer_id).maybeSingle()
      : { data: null };
    const email = String((c as { email?: string } | null)?.email ?? "");
    if (!email.includes("@")) continue;
    const prenom = String((c as { first_name?: string } | null)?.first_name ?? "");
    await sendEmail({
      to: email,
      fromName: marque,
      replyTo: company.reply_to_email || company.email || undefined,
      subject: quote ? `${marque} · votre devis ${String(d.ref)}` : `${marque} · rappel : facture ${String(d.ref)}`,
      text: quote
        ? `Bonjour ${prenom},\n\nJe reviens vers vous au sujet du devis ${String(d.ref)} (${eur(Number(d.total_ttc ?? 0))}), valable jusqu'au ${frDate(d.valid_until)}.\nAvez-vous pu le regarder ? Je peux l'ajuster si besoin : répondez simplement à cet e-mail.\n\nÀ très vite,\n${marque}`
        : `Bonjour ${prenom},\n\nPetit rappel : la facture ${String(d.ref)} du ${frDate(d.issued_on)} (${eur(Number(d.total_ttc ?? 0))}) n'est pas encore réglée.\nSi c'est déjà fait, merci de ne pas tenir compte de ce message.\n\nBelle journée,\n${marque}`,
    });
    await db
      .from("art_documents")
      .update({ reminder_count: Number(d.reminder_count ?? 0) + 1, last_reminder_on: today.toISOString().slice(0, 10) })
      .eq("id", d.id);
    sent++;
  }
  return sent;
}

/** Rétractation en ligne : accusé de réception à la cliente (support durable, sans délai) + alerte à l'artisane. */
export async function notifyArtWithdrawal(db: ArtDb, withdrawalId: string) {
  const { data: w } = await db.from("art_withdrawals").select("*").eq("id", withdrawalId).single();
  if (!w) return;
  const r = w as Record<string, unknown>;
  const companyId = String(r["company_id"]);
  const [settings, company] = await Promise.all([readArtSettings(db, companyId), companyOf(db, companyId)]);
  const marque = settings.trade_name || company.name;
  const when = new Date(String(r["created_at"])).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long", timeStyle: "short" });
  const line = (k: string, v: unknown) => (v ? `${k} : ${String(v)}\n` : "");
  const recap = `${line("Référence", r["ref"])}${line("Commande ou facture", r["order_ref"])}${line("Produits", r["items"])}${line("Commandé le", r["ordered_on"])}${line("Reçu le", r["received_on"])}${line("Nom", [r["first_name"], r["last_name"]].filter(Boolean).join(" "))}${line("E-mail", r["email"])}${line("Message", r["message"])}`;
  await sendEmail({
    to: String(r["email"]),
    fromName: marque,
    replyTo: company.reply_to_email || company.email || undefined,
    subject: `${marque} · accusé de réception de votre rétractation ${String(r["ref"])}`,
    text: `Bonjour ${String(r["first_name"] ?? "")},\n\nNous avons bien reçu votre demande de rétractation le ${when}.\n\n${recap}\nRenvoyez le produit complet, dans son emballage d'origine, dans les 14 jours, à l'adresse indiquée dans nos conditions générales de vente. Le remboursement intervient dans les 14 jours suivant votre demande, et au plus tard à réception du produit. Un coffret fermé ou une bougie jamais allumée est remboursé en entier ; une bougie allumée ou un fondant entamé a perdu de sa valeur, et le remboursement est diminué de cette perte (article L221-23 du Code de la consommation).\n\nConservez cet e-mail : il vaut accusé de réception.\n\n${marque}`,
  });
  await db.from("art_withdrawals").update({ ack_sent_at: new Date().toISOString() }).eq("id", withdrawalId);
  const to = await ownerEmail(db, companyId, settings.notify_email);
  if (to)
    await sendEmail({
      to,
      subject: `${marque} : demande de rétractation ${String(r["ref"])}`,
      text: `Une cliente se rétracte.\n\n${recap}\nÀ traiter : ${siteOrigin()}/retractations`,
    });
}
