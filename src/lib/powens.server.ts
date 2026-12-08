import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { admin } from "./team.server";

/**
 * Connexion bancaire (Powens, agrégation DSP2).
 * Variables Netlify : POWENS_DOMAIN (ex. « monnegoce » pour monnegoce.biapi.pro), POWENS_CLIENT_ID, POWENS_CLIENT_SECRET.
 * Le logiciel ne voit jamais les identifiants bancaires : le client s'authentifie sur la fenêtre sécurisée de Powens.
 */
const env = () => ({
  domain: process.env["POWENS_DOMAIN"],
  id: process.env["POWENS_CLIENT_ID"],
  secret: process.env["POWENS_CLIENT_SECRET"],
});
export const powensConfigured = () => {
  const e = env();
  return Boolean(e.domain && e.id && e.secret);
};
const api = (path: string) => `https://${env().domain}.biapi.pro/2.0${path}`;

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const res = await fetch(api(path), {
    ...rest,
    headers: {
      accept: "application/json",
      ...(rest.body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`Powens ${res.status}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

type Account = {
  id: number;
  name?: string;
  original_name?: string;
  balance?: number | null;
  disabled?: boolean | null;
  deleted?: unknown;
};
type Tx = {
  id: number;
  id_account: number;
  date?: string;
  rdate?: string;
  value?: number | null;
  wording?: string;
  original_wording?: string;
  simplified_wording?: string;
  coming?: boolean;
  deleted?: unknown;
};

const origin = () => (process.env["SITE_URL"] || process.env["URL"] || "").replace(/\/+$/, "");

/** Crée (si besoin) l'utilisateur Powens de la société et renvoie l'adresse de la fenêtre sécurisée de connexion. */
export async function startConnection(companyId: string): Promise<string> {
  const e = env();
  const db = (await admin()) as unknown as SupabaseClient;
  const cur = await db
    .from("bank_connections")
    .select("powens_user_id,access_token")
    .eq("company_id", companyId)
    .maybeSingle();
  let row = cur.data as { powens_user_id: number; access_token: string } | null;
  if (!row) {
    const init = await call<{ auth_token: string; id_user: number }>("/auth/init", {
      method: "POST",
      body: JSON.stringify({ client_id: e.id, client_secret: e.secret }),
    });
    row = { powens_user_id: init.id_user, access_token: init.auth_token };
  }
  const state = randomBytes(24).toString("hex");
  const up = await db.from("bank_connections").upsert(
    {
      company_id: companyId,
      powens_user_id: row.powens_user_id,
      access_token: row.access_token,
      pending_state: state,
      pending_at: new Date().toISOString(),
    },
    { onConflict: "company_id" },
  );
  if (up.error) throw new Error("Connexion bancaire indisponible.");
  const code = await call<{ code: string }>("/auth/token/code?type=singleAccess", {
    token: row.access_token,
  });
  const q = new URLSearchParams({
    domain: `${e.domain}.biapi.pro`,
    client_id: String(e.id),
    redirect_uri: `${origin()}/api/powens-callback`,
    code: code.code,
    state,
  });
  return `https://webview.powens.com/fr/connect?${q.toString()}`;
}

/** Récupère comptes et mouvements, les range dans le journal bancaire (sans doublon) ; le rapprochement existant fait la suite. */
export async function syncCompany(companyId: string): Promise<{ accounts: number; added: number }> {
  const db = (await admin()) as unknown as SupabaseClient;
  const c = await db
    .from("bank_connections")
    .select("access_token")
    .eq("company_id", companyId)
    .maybeSingle();
  const token = (c.data as { access_token?: string } | null)?.access_token;
  if (!token) throw new Error("Aucune banque connectée.");
  try {
    const accs =
      (await call<{ accounts?: Account[] }>("/users/me/accounts", { token })).accounts ?? [];
    const live = accs.filter((a) => !a.deleted && !a.disabled);
    const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    const txs: Tx[] = [];
    let path: string | null = `/users/me/transactions?limit=1000&min_date=${since}`;
    for (let i = 0; path && i < 30; i++) {
      const page: { transactions?: Tx[]; _links?: { next?: { href?: string } | null } } =
        await call(path, { token });
      txs.push(...(page.transactions ?? []));
      const next: string | undefined = page._links?.next?.href;
      path = next ? next.replace(/^https?:\/\/[^/]+\/2\.0/, "") : null;
    }
    const usable = txs.filter(
      (t) => !t.deleted && !t.coming && t.value && t.value !== 0 && (t.date || t.rdate),
    );
    let added = 0;
    for (const a of live) {
      const link = await db
        .from("bank_provider_accounts")
        .select("bank_account_id")
        .eq("company_id", companyId)
        .eq("powens_account_id", a.id)
        .maybeSingle();
      let bankId = (link.data as { bank_account_id?: string } | null)?.bank_account_id;
      const mine = usable.filter((t) => t.id_account === a.id);
      if (!bankId) {
        const sum = mine.reduce((s, t) => s + Number(t.value), 0);
        const first = mine.map((t) => String(t.date ?? t.rdate)).sort()[0] ?? since;
        const ins = await db
          .from("bank_accounts")
          .insert({
            company_id: companyId,
            name: a.name || a.original_name || "Compte bancaire",
            opening_date: first,
            opening_balance: Math.round(((a.balance ?? 0) - sum) * 100) / 100,
          })
          .select("id")
          .maybeSingle();
        bankId = (ins.data as { id?: string } | null)?.id;
        if (!bankId) continue;
        await db.from("bank_provider_accounts").insert({
          company_id: companyId,
          powens_account_id: a.id,
          bank_account_id: bankId,
          label: a.name ?? "",
        });
      }
      const rows = mine.map((t) => ({
        company_id: companyId,
        account_id: bankId,
        booked_on: String(t.date ?? t.rdate),
        label: (t.simplified_wording || t.wording || t.original_wording || "Mouvement").slice(
          0,
          300,
        ),
        amount_ttc: Number(t.value),
        external_key: `powens:${t.id}`,
      }));
      for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500);
        const r = await db
          .from("bank_transactions")
          .upsert(part, {
            onConflict: "company_id,account_id,external_key",
            ignoreDuplicates: true,
          })
          .select("id");
        added += (r.data ?? []).length;
      }
    }
    await db
      .from("bank_connections")
      .update({ last_sync_at: new Date().toISOString(), last_error: null })
      .eq("company_id", companyId);
    return { accounts: live.length, added };
  } catch (e) {
    await db
      .from("bank_connections")
      .update({ last_error: e instanceof Error ? e.message : "Erreur" })
      .eq("company_id", companyId);
    throw e;
  }
}

/** Retour de la fenêtre de connexion : le jeton « state » retrouve la société, sans session ni identifiant dans l'adresse. */
export async function completeByState(state: string): Promise<string | null> {
  const db = (await admin()) as unknown as SupabaseClient;
  const r = await db
    .from("bank_connections")
    .select("company_id,pending_at")
    .eq("pending_state", state)
    .maybeSingle();
  const row = r.data as { company_id: string; pending_at: string | null } | null;
  if (!row || !row.pending_at || Date.now() - new Date(row.pending_at).getTime() > 60 * 60 * 1000)
    return null;
  await db
    .from("bank_connections")
    .update({ pending_state: null, pending_at: null })
    .eq("company_id", row.company_id);
  return row.company_id;
}

export async function companyByToken(token: string): Promise<string | null> {
  const db = (await admin()) as unknown as SupabaseClient;
  const r = await db
    .from("bank_connections")
    .select("company_id")
    .eq("access_token", token)
    .maybeSingle();
  return (r.data as { company_id?: string } | null)?.company_id ?? null;
}

export async function disconnect(companyId: string): Promise<void> {
  const db = (await admin()) as unknown as SupabaseClient;
  const c = await db
    .from("bank_connections")
    .select("access_token")
    .eq("company_id", companyId)
    .maybeSingle();
  const token = (c.data as { access_token?: string } | null)?.access_token;
  if (token) await call("/users/me", { method: "DELETE", token }).catch(() => undefined);
  await db.from("bank_connections").delete().eq("company_id", companyId);
  await db.from("bank_provider_accounts").delete().eq("company_id", companyId);
}
