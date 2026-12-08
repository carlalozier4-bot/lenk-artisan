/** Client B2Brouter minimal (API REST via fetch). Clé : B2BROUTER_API_KEY (clé `test_…` = bac à sable), jamais côté navigateur. */
const PROD = "https://api.b2brouter.net", STAGING = "https://api-staging.b2brouter.net";
/** Adresses essayées dans l'ordre : production (qui sert aussi le bac à sable), puis staging pour une clé `test_` refusée. B2BROUTER_API_BASE force une adresse. */
const bases = (key: string) => (process.env["B2BROUTER_API_BASE"] ? [process.env["B2BROUTER_API_BASE"].trim().replace(/\/$/, "")] : key.startsWith("test_") ? [PROD, STAGING] : [PROD]);
export class B2BError extends Error {}
/** Clé nettoyée : espaces, retours à la ligne et guillemets collés par erreur sont retirés. */
const apiKey = () => (process.env["B2BROUTER_API_KEY"] ?? "").trim().replace(/^["']|["']$/g, "").trim();
export const b2bConfigured = () => Boolean(apiKey());
export const b2bSandbox = () => apiKey().startsWith("test_");
async function b2b<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = apiKey();
  if (!key) throw new B2BError("La facture électronique n'est pas encore configurée (B2BROUTER_API_KEY).");
  const init = { method, headers: { "X-B2B-API-Key": key, "X-B2B-API-Version": process.env["B2BROUTER_API_VERSION"] ?? "2026-04-20", accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) };
  const tried: string[] = []; let res!: Response;
  for (const base of bases(key)) { tried.push(base.replace("https://", "")); res = await fetch(`${base}${path}`, init); if (res.status !== 401) break; }
  const text = await res.text(); let json: unknown = null; try { json = text ? JSON.parse(text) : null; } catch { /* réponse non JSON */ }
  if (res.status === 401) throw new B2BError(`B2Brouter a refusé la clé API (401). Vérifiez la variable B2BROUTER_API_KEY : clé générée dans le bac à sable, collée sans espace, puis nouveau déploiement. Clé reçue : ${key.slice(0, 5)}… (${key.length} caractères). Adresses essayées : ${tried.join(", ")}.`);
  if (!res.ok) {
    const detail = errorText(json) || text.slice(0, 300) || "erreur inconnue";
    // Destinataire français sans format réglementaire publié dans l'annuaire : message clair, avec la marche à suivre.
    if (/only a France-regulated format/i.test(detail) || /receiver does not publish/i.test(detail)) throw new B2BError("Le client destinataire n'est pas joignable par facture électronique : il n'a pas encore publié de format réglementaire auprès de sa plateforme agréée. Demandez-lui d'activer la réception chez sa plateforme, ou envoyez-lui la facture par e-mail / PDF en attendant. (Client particulier : la facture simplifiée part sans cette condition.)");
    throw new B2BError(`B2Brouter (${res.status}) : ${detail}`);
  }
  return json as T;
}
export function errorText(j: unknown): string {
  if (!j || typeof j !== "object") return "";
  const o = j as Record<string, unknown>, e = o["errors"] ?? o["error"] ?? o["message"];
  if (typeof e === "string") return e;
  if (e && typeof e === "object") return JSON.stringify(e).slice(0, 400);
  return "";
}
type Obj = Record<string, unknown>;
const idOf = (r: unknown, what: string) => { const o = (r && typeof r === "object" ? ((r as Obj)["account"] ?? (r as Obj)["contact"] ?? (r as Obj)["invoice"] ?? r) : null) as Obj | null; const id = o?.["id"]; if (id === undefined || id === null) throw new B2BError(`Réponse B2Brouter inattendue (${what}).`); return String(id); };
export const createAccount = async (payload: unknown) => idOf(await b2b("POST", "/accounts", payload), "compte");
export const createContact = async (accountId: string, payload: unknown) => idOf(await b2b("POST", `/accounts/${accountId}/contacts`, payload), "contact");
export async function createInvoice(accountId: string, payload: unknown) { const r = await b2b<Obj>("POST", `/accounts/${accountId}/invoices`, payload); const o = ((r["invoice"] as Obj | undefined) ?? r); return { id: idOf(r, "facture"), state: String(o["state"] ?? "pending") }; }
export async function getInvoice(invoiceId: string) { const r = await b2b<Obj>("GET", `/invoices/${invoiceId}`); const o = ((r["invoice"] as Obj | undefined) ?? r); return { state: String(o["state"] ?? "pending"), error: typeof o["error_message"] === "string" ? (o["error_message"] as string) : typeof o["error"] === "string" ? (o["error"] as string) : "" }; }
/** Factures fournisseurs reçues et pas encore acquittées de ce compte (références seulement). */
export async function listReceived(accountId: string): Promise<string[]> {
  const r = await b2b<Obj>("GET", `/accounts/${accountId}/invoices?type=ReceivedInvoice&limit=100&offset=0`);
  const list = Array.isArray(r["invoices"]) ? (r["invoices"] as Obj[]) : Array.isArray(r) ? (r as unknown as Obj[]) : [];
  return list.map((i) => String(i["id"] ?? "")).filter(Boolean);
}
export const getReceived = (invoiceId: string) => b2b<unknown>("GET", `/invoices/${invoiceId}?include=lines`);
/** Marque la facture reçue comme acquittée : elle ne réapparaît plus dans la liste. */
/** Active la facture électronique auprès de l'administration (DGFiP) : inscription à l'annuaire et réception Peppol. */
export const createDgfipSetting = (accountId: string, payload: unknown) => b2b("POST", `/accounts/${accountId}/tax_report_settings`, payload);
/** Joint le PDF de LENK OS (en français) comme présentation officielle de la facture : la plateforme le livre tel quel. */
export async function attachPdfView(invoiceId: string, bytes: Uint8Array, filename: string) {
  const key = apiKey(); if (!key) throw new B2BError("La facture électronique n'est pas encore configurée (B2BROUTER_API_KEY).");
  const headers = { "X-B2B-API-Key": key, "X-B2B-API-Version": process.env["B2BROUTER_API_VERSION"] ?? "2026-04-20", "content-type": "application/octet-stream" };
  let res!: Response;
  for (const base of bases(key)) { res = await fetch(`${base}/invoices/${invoiceId}/add_attachment?filename=${encodeURIComponent(filename)}&use_as_pdf_view=true`, { method: "POST", headers, body: bytes as BodyInit }); if (res.status !== 401) break; }
  if (!res.ok) throw new B2BError(`B2Brouter (${res.status}) : le PDF de la facture n'a pas pu être joint.`);
}
/** Déclenche l'envoi d'une facture restée « créée » (statut new) chez la plateforme. */
export async function sendCreatedInvoice(invoiceId: string) { await b2b("POST", `/invoices/send_invoice/${invoiceId}`); }
export async function ackInvoice(invoiceId: string) { await b2b("POST", `/invoices/${invoiceId}/ack`); }
/** Fichier d'origine d'une facture reçue (PDF ou XML selon l'expéditeur). */
export async function downloadOriginal(invoiceId: string, kind: 'original' | 'legal' | 'pdf' = 'original'): Promise<{ bytes: Uint8Array; contentType: string }> {
  const key = apiKey(); if (!key) throw new B2BError("La facture électronique n'est pas encore configurée (B2BROUTER_API_KEY).");
  const headers = { "X-B2B-API-Key": key, "X-B2B-API-Version": process.env["B2BROUTER_API_VERSION"] ?? "2026-04-20" };
  let res!: Response;
  for (const base of bases(key)) { res = await fetch(`${base}/invoices/${invoiceId}/as/${kind === 'pdf' ? 'pdf.invoice?download=true' : kind}`, { headers }); if (res.status !== 401) break; }
  if (res.status === 422 && kind === 'legal') throw new B2BError("LEGAL_NOT_READY");
  if (!res.ok) throw new B2BError(`B2Brouter (${res.status}) : fichier indisponible.`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type") ?? "application/octet-stream" };
}
/** Refuse une facture reçue, avec le motif transmis à l'émetteur. */
export async function refuseInvoice(invoiceId: string, reason: string) { await b2b("POST", `/invoices/${invoiceId}/mark_as`, { state: "refused", reason }); }
