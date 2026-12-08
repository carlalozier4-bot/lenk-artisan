import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Accès aux assistants IA (serveur uniquement).
 * - Texte et analyse d'images : API Anthropic (ANTHROPIC_API_KEY).
 * - Transcription de la voix : API compatible OpenAI (OPENAI_API_KEY), car l'API Anthropic ne traite pas l'audio.
 * - Plafond d'appels par entreprise et par jour (AI_DAILY_CALLS_PER_COMPANY, 50 par défaut).
 * Sans clé, les fonctions échouent avec un message clair : rien ne casse, la fonctionnalité est simplement indisponible.
 */

export class AiError extends Error {}

/** Cause lisible d’un refus de l’API (code + message d’erreur du fournisseur, tronqué ; jamais le corps brut). */
export function anthropicCause(status: number, body: string) {
  if (status === 401 || status === 403) return "clé API refusée : vérifiez ANTHROPIC_API_KEY";
  if (status === 402 || /credit balance|billing/i.test(body)) return "crédit API insuffisant sur le compte Anthropic";
  if (status === 404) return "modèle introuvable : vérifiez ANTHROPIC_MODEL";
  if (status === 429) return "trop de demandes, réessayez dans une minute";
  if (status >= 500) return "service Anthropic momentanément surchargé";
  let message = "";
  try {
    const parsed = JSON.parse(body) as { error?: { message?: unknown } };
    if (typeof parsed.error?.message === "string") message = parsed.error.message.slice(0, 200);
  } catch {
    /* corps non JSON : on garde seulement le code */
  }
  return message ? `erreur ${status} : ${message}` : `erreur ${status}`;
}

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const DEFAULT_MODEL = "claude-sonnet-5-5";

export type AiContent =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } }
  | { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } };

/** Un PDF ou une image reçu sous forme de data URL, prêt à être envoyé à l'assistant. */
export function fileFromDataUrl(dataUrl: string): AiContent {
  const pdf = /^data:application\/pdf;base64,(.+)$/.exec(dataUrl);
  if (pdf) return { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf[1]! } };
  return imageFromDataUrl(dataUrl);
}

export function imageFromDataUrl(dataUrl: string): AiContent {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!match) throw new AiError("Image non reconnue");
  return { type: "image", source: { type: "base64", media_type: match[1]!, data: match[2]! } };
}

async function enforceDailyCap(supabase: SupabaseClient, companyId: string) {
  const cap = Number(process.env["AI_DAILY_CALLS_PER_COMPANY"] ?? 50);
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error } = await supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .gte("created_at", since);
  if (error) throw new AiError("Suivi de consommation indisponible");
  if ((count ?? 0) >= cap) {
    throw new AiError(
      "Limite quotidienne d’utilisation de l’assistant atteinte. Réessayez demain.",
    );
  }
}

/** Quota mensuel de l'entreprise (selon son offre), consommation du mois et crédits achetés restants. */
export async function aiQuotaStatus(supabase: SupabaseClient, companyId: string) {
  const { data, error } = await supabase.rpc("ai_quota_status", { _company: companyId });
  const v = data as { used?: unknown; quota?: unknown; credits?: unknown; unlimited?: unknown } | null;
  if (error || !v || typeof v.used !== "number" || typeof v.quota !== "number") throw new AiError("Suivi de consommation indisponible");
  return { used: v.used, quota: v.quota, credits: typeof v.credits === "number" ? v.credits : 0, unlimited: v.unlimited === true };
}

/** Autorise une lecture : dans le quota du mois, sinon en consommant un crédit acheté. Renvoie true si un crédit a été consommé. */
export const CHAT_QUOTA_MESSAGE = "Vous avez utilisé vos messages offerts du mois (4 à l’inscription, puis 2 par mois). Achetez des messages pour continuer à parler à l’assistant.";
async function authorizeCall(supabase: SupabaseClient, companyId: string, quota: "reading" | "chat" | "none" = "reading") {
  if (quota === "none") return false; // quota géré par l'appelant (ex. analyses de relevés)
  const rpc = quota === "chat" ? "chat_authorize" : "ai_authorize";
  const tool = quota === "chat" ? "chat" : "receipts";
  /** Rachat automatique (si le dirigeant l'a activé) : jamais bloquant, renvoie true si des crédits ont été ajoutés. */
  const recharge = async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { maybeAutoRechargeAi } = await import("./ai-autorecharge.server");
      return await maybeAutoRechargeAi(supabaseAdmin as unknown as SupabaseClient, companyId, tool);
    } catch { return false; }
  };
  let { data, error } = await supabase.rpc(rpc, { _company: companyId });
  let v = data as { allowed?: unknown; used?: unknown; quota?: unknown; consumed_credit?: unknown } | null;
  if (error || !v || typeof v.allowed !== "boolean") throw new AiError("Suivi de consommation indisponible");
  if (!v.allowed && (await recharge())) {
    // Plus de crédits mais un rachat automatique vient d'être fait : on retente une fois.
    ({ data, error } = await supabase.rpc(rpc, { _company: companyId }));
    v = data as typeof v;
    if (error || !v || typeof v.allowed !== "boolean") throw new AiError("Suivi de consommation indisponible");
  }
  if (!v.allowed && quota === "chat") throw new AiError(CHAT_QUOTA_MESSAGE);
  if (!v.allowed) {
    throw new AiError(`Quota de lectures IA du mois atteint (${String(v.used)} sur ${String(v.quota)}). Il se renouvelle le 1er du mois ; achetez un pack de lectures ou passez à une offre supérieure.`);
  }
  if (v.consumed_credit === true) await recharge();
  return v.consumed_credit === true;
}

/** Rend le crédit si l'appel à l'IA a échoué (seul le serveur peut le faire). */
async function refundCredit(companyId: string, quota: "reading" | "chat" | "none" = "reading") {
  if (quota === "none") return;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await (supabaseAdmin as unknown as SupabaseClient).rpc(quota === "chat" ? "chat_refund_credit" : "ai_refund_credit", { _company: companyId });
  } catch { /* au pire, le client perd un crédit : le support peut le rendre */ }
}

async function recordUsage(
  supabase: SupabaseClient,
  companyId: string,
  kind: string,
  inputTokens: number,
  outputTokens: number,
) {
  await supabase.from("ai_usage").insert({
    company_id: companyId,
    kind,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
  });
}

type AskOptions = {
  supabase: SupabaseClient;
  companyId: string;
  /** Étiquette pour le suivi de consommation. */
  kind: string;
  system: string;
  content: string | AiContent[];
  /** Si fourni, la réponse est un objet JSON conforme à ce schéma. */
  schema?: Record<string, unknown>;
  schemaName?: string;
  maxTokens?: number;
  /** Modèle à essayer en premier (ex. plus rapide) ; en cas de « modèle introuvable », le modèle par défaut est utilisé. */
  model?: string;
  /** Autorise des recherches web limitées à des sources officielles ; les sources sont ajoutées à la réponse. Retombe sur une réponse sans recherche si l'option n'est pas activée côté Anthropic. */
  /** « chat » : messages de l'assistant (4 offerts à l'inscription puis 2 par mois, puis crédits de messages) ; « reading » (défaut) : lectures de justificatifs. */
  quota?: "reading" | "chat" | "none";
  webSearch?: { domains: string[]; maxUses?: number };
};

export async function askClaude(
  options: AskOptions & { schema: Record<string, unknown> },
): Promise<unknown>;
export async function askClaude(options: AskOptions & { schema?: undefined }): Promise<string>;
export async function askClaude(options: AskOptions): Promise<unknown> {
  const apiKey = process.env["ANTHROPIC_API_KEY"];
  if (!apiKey) throw new AiError("L’assistant n’est pas encore activé sur ce service.");
  await enforceDailyCap(options.supabase, options.companyId);
  const usedCredit = await authorizeCall(options.supabase, options.companyId, options.quota);

  const defaultModel = process.env["ANTHROPIC_MODEL"] ?? DEFAULT_MODEL;
  const models = Array.from(new Set([options.model, defaultModel].filter((m): m is string => !!m)));
  const body: Record<string, unknown> = {
    model: models[0],
    max_tokens: options.maxTokens ?? 4096,
    system: options.system,
    messages: [{ role: "user", content: options.content }],
  };
  if (options.schema) {
    const name = options.schemaName ?? "resultat";
    body["tools"] = [
      { name, description: "Renvoyer le résultat structuré.", input_schema: options.schema },
    ];
    // Certains modèles refusent tool_choice « tool » : on laisse le choix « auto » et on impose l'outil par consigne.
    body["tool_choice"] = { type: "auto" };
    body["system"] = `${options.system}\n\nRéponds uniquement en appelant l'outil « ${name} », sans texte autour.`;
  }

  const searchTool = options.webSearch && !options.schema
    ? [{ type: "web_search_20250305", name: "web_search", max_uses: options.webSearch.maxUses ?? 3, allowed_domains: options.webSearch.domains, user_location: { type: "approximate", country: "FR", timezone: "Europe/Paris" } }]
    : null;
  if (searchTool) body["tools"] = searchTool;

  let response: Response;
  try {
    response = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(body),
    });
    if (response.status === 404 && models.length > 1) {
      response = await fetch(ANTHROPIC_URL, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ ...body, model: models[1] }),
      });
    }
    // Recherche web non activée ou refusée : on répond sans elle plutôt que d'échouer.
    if (searchTool && (response.status === 400 || response.status === 403)) {
      const { tools: _omit, ...plain } = body;
      void _omit;
      response = await fetch(ANTHROPIC_URL, { method: "POST", headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, body: JSON.stringify(plain) });
    }
  } catch {
    if (usedCredit) await refundCredit(options.companyId, options.quota);
    throw new AiError(
      "L’assistant est indisponible. Votre saisie est conservée ; réessayez ultérieurement.",
    );
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    console.error("[ai] Anthropic", response.status, detail);
    if (usedCredit) await refundCredit(options.companyId, options.quota);
    throw new AiError(
      `L’assistant est indisponible (${anthropicCause(response.status, detail)}). Votre saisie est conservée ; réessayez ultérieurement.`,
    );
  }
  const json = (await response.json()) as {
    stop_reason?: string;
    content?: Array<{ type: string; text?: string; input?: unknown; citations?: Array<{ url?: string; title?: string }> }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  await recordUsage(
    options.supabase,
    options.companyId,
    options.kind,
    json.usage?.input_tokens ?? 0,
    json.usage?.output_tokens ?? 0,
  );
  if (json.stop_reason === "refusal")
    throw new AiError("La demande a été refusée par l’assistant.");

  if (options.schema) {
    const tool = json.content?.find((block) => block.type === "tool_use");
    if (!tool || tool.input === undefined)
      throw new AiError("Réponse de l’assistant inexploitable");
    return tool.input;
  }
  const text = (json.content ?? [])
    .map((block) => (block.type === "text" ? (block.text ?? "") : ""))
    .join("");
  if (!text.trim() && searchTool) {
    // Recherche web interrompue (pause_turn) ou sans texte : on poursuit, puis en dernier recours on répond sans recherche.
    const post = (b: Record<string, unknown>) => fetch(ANTHROPIC_URL, { method: "POST", headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, body: JSON.stringify(b) });
    const extract = (j: typeof json) => (j.content ?? []).map((b) => (b.type === "text" ? (b.text ?? "") : "")).join("");
    let cur = json, acc = "";
    for (let i = 0; i < 3 && !acc.trim() && cur.stop_reason === "pause_turn"; i++) {
      const r = await post({ ...body, messages: [...(body["messages"] as unknown[]), { role: "assistant", content: cur.content }] });
      if (!r.ok) break;
      cur = (await r.json()) as typeof json;
      acc = extract(cur);
      await recordUsage(options.supabase, options.companyId, `${options.kind}_suite`, cur.usage?.input_tokens ?? 0, cur.usage?.output_tokens ?? 0);
    }
    if (!acc.trim()) {
      const { tools: _t, ...plain } = body; void _t;
      const r = await post({ ...plain, system: `${options.system}\n\nRéponds directement avec ce que tu sais, sans recherche web.` });
      if (r.ok) { const j = (await r.json()) as typeof json; acc = extract(j); await recordUsage(options.supabase, options.companyId, `${options.kind}_suite`, j.usage?.input_tokens ?? 0, j.usage?.output_tokens ?? 0); }
      if (acc.trim()) return acc;
    } else {
      const seen = new Map<string, string>();
      for (const b of [...(json.content ?? []), ...(cur.content ?? [])]) for (const c of b.citations ?? []) if (c.url && !seen.has(c.url)) seen.set(c.url, c.title || c.url);
      return seen.size ? `${acc.trim()}\n\nSources :\n${[...seen].slice(0, 5).map(([u, t]) => `- ${t} : ${u}`).join("\n")}` : acc;
    }
  }
  if (!text.trim()) { if (usedCredit) await refundCredit(options.companyId, options.quota); throw new AiError("Aucune réponse reçue"); }
  if (searchTool) {
    const seen = new Map<string, string>();
    for (const b of json.content ?? []) for (const c of b.citations ?? []) if (c.url && !seen.has(c.url)) seen.set(c.url, c.title || c.url);
    if (seen.size) return `${text.trim()}\n\nSources :\n${[...seen].slice(0, 5).map(([u, t]) => `- ${t} : ${u}`).join("\n")}`;
  }
  return text;
}

/** Le service de transcription reconnaît le format d'après l'extension du nom de fichier. */
const AUDIO_EXT: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/wav": "wav", "audio/x-m4a": "m4a" };
/** Message utile selon la réponse du service de transcription (la cause exacte reste dans les journaux du serveur). */
export function transcriptionError(status: number): string {
  if (status === 401 || status === 403) return "Le service de transcription est mal configuré (clé d’accès refusée). Prévenez l’administrateur de l’application : votre enregistrement n’est pas perdu, réessayez après correction.";
  if (status === 429) return "Le service de transcription est saturé ou ses crédits sont épuisés. Réessayez dans quelques minutes.";
  if (status === 400 || status === 413 || status === 415) return "Format ou durée de l’enregistrement non pris en charge : recommencez avec une dictée plus courte.";
  return "Transcription indisponible. Votre enregistrement reste disponible.";
}

/** Transcription de la voix (français). Nécessite OPENAI_API_KEY. */
export async function transcribeFrench(
  supabase: SupabaseClient,
  companyId: string,
  audio: Blob,
): Promise<string> {
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) throw new AiError("La dictée vocale n’est pas encore activée sur ce service.");
  await enforceDailyCap(supabase, companyId);
  const form = new FormData();
  form.append("file", audio, `dictee.${AUDIO_EXT[audio.type.split(";")[0] ?? ""] ?? "webm"}`);
  form.append("model", process.env["TRANSCRIBE_MODEL"] ?? "gpt-4o-transcribe");
  form.append("language", "fr");
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}` },
      body: form,
    });
  } catch {
    throw new AiError("Transcription indisponible. Votre enregistrement reste disponible.");
  }
  if (!response.ok) {
    console.error("[ai] transcription", response.status, (await response.text()).slice(0, 500));
    throw new AiError(transcriptionError(response.status));
  }
  const { text } = (await response.json()) as { text?: string };
  await recordUsage(supabase, companyId, "transcription", 0, 0);
  if (!text?.trim()) throw new AiError("Aucune parole reconnue");
  return text;
}
