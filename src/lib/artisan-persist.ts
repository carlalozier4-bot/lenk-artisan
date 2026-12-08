import {
  ART_DEFAULTS,
  ART_FIELDS,
  DEFAULT_ART_SETTINGS,
  type ArtCell,
  type ArtRow,
  type ArtSettings,
  type ArtTable,
} from "./artisan";

/* Accès non typé aux tables art_* (types Supabase à régénérer) ; colonnes filtrées par ART_FIELDS. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- voir ci-dessus
export type ArtDb = { from: (t: string) => any };

/** Convertit les valeurs du formulaire selon le type de chaque champ ; ignore toute colonne non déclarée. */
export function cleanArt(table: ArtTable, input: Record<string, unknown>): Record<string, ArtCell> {
  const out: Record<string, ArtCell> = {};
  for (const f of ART_FIELDS[table]) {
    if (!(f.key in input)) continue;
    const raw = input[f.key];
    const empty = raw === null || raw === undefined || raw === "";
    let v: ArtCell;
    switch (f.kind) {
      case "number":
      case "decimal":
      case "money":
      case "score":
        v = empty ? null : Number(String(raw).replace(/\s/g, "").replace(",", "."));
        if (v !== null && !Number.isFinite(v)) throw new Error(`${f.label} : nombre invalide.`);
        if (v !== null && v < 0 && f.key !== "followers_gained")
          throw new Error(`${f.label} : la valeur ne peut pas être négative.`);
        if (v !== null && (f.kind === "number" || f.kind === "score")) v = Math.round(v);
        if (v !== null && f.kind === "score" && (v < 1 || v > 5))
          throw new Error(`${f.label} : note de 1 à 5.`);
        break;
      case "percent":
        v = empty ? null : Number(String(raw).replace(",", ".")) / 100;
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > 1))
          throw new Error(`${f.label} : pourcentage entre 0 et 100.`);
        break;
      case "bool":
        v = raw === true || raw === "on" || raw === "true";
        break;
      case "date":
        v = empty ? null : String(raw).slice(0, 10);
        if (v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v))
          throw new Error(`${f.label} : date invalide.`);
        break;
      case "time":
        v = empty ? null : String(raw).slice(0, 5);
        if (v !== null && !/^\d{2}:\d{2}$/.test(v)) throw new Error(`${f.label} : heure invalide.`);
        break;
      default:
        v = empty ? (f.kind === "ref" ? null : "") : String(raw).trim();
    }
    if (f.key === "ref" && typeof v === "string") v = v.toUpperCase().replace(/\s+/g, "-");
    if (f.key === "slug" && typeof v === "string")
      v = v
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    if (f.key === "email" && typeof v === "string") {
      v = v.toLowerCase();
      if (v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error("E-mail invalide.");
    }
    if (f.required && (v === null || v === "")) throw new Error(`${f.label} est obligatoire.`);
    const fallback = ART_DEFAULTS[table]?.[f.key];
    if (
      (v === null || v === "") &&
      fallback !== undefined &&
      f.kind !== "text" &&
      f.kind !== "textarea"
    )
      v = fallback;
    out[f.key] = v;
  }
  return out;
}

/** Messages lisibles pour les erreurs de la base (contraintes, déclencheurs). */
export function friendlyArtError(e: { message: string; code?: string }): string {
  if (e.code === "23505") {
    if (e.message.includes("email")) return "Une cliente a déjà cet e-mail.";
    if (e.message.includes("slug")) return "Cet identifiant pour le site est déjà pris.";
    if (e.message.includes("noted_on")) return "Un relevé existe déjà à cette date.";
    return "Cette référence existe déjà.";
  }
  if (e.code === "23503")
    return "Cet élément est utilisé ailleurs (commande, lot, recette…) : il ne peut pas être supprimé.";
  if (e.code === "23514") return "Une valeur est hors des limites autorisées.";
  if (e.code === "42501") return "Accès refusé pour cette entreprise.";
  // Messages écrits en français par les déclencheurs de la base : on les montre tels quels.
  if (/[éèàù]/.test(e.message) && e.message.length < 300) return e.message;
  return "Enregistrement impossible.";
}

export async function readArtSettings(db: ArtDb, companyId: string): Promise<ArtSettings> {
  const { data, error } = await db
    .from("art_settings")
    .select("*")
    .eq("company_id", companyId)
    .maybeSingle();
  if (error) throw new Error(friendlyArtError(error));
  const row = (data ?? {}) as Record<string, unknown>;
  const out = { ...DEFAULT_ART_SETTINGS } as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_ART_SETTINGS)) {
    if (row[k] === undefined) continue;
    const def = (DEFAULT_ART_SETTINGS as Record<string, unknown>)[k];
    out[k] = typeof def === "number" && row[k] !== null ? Number(row[k]) : row[k];
  }
  if (row["opening_balance"] !== null && row["opening_balance"] !== undefined)
    out["opening_balance"] = Number(row["opening_balance"]);
  return out as ArtSettings;
}

export async function persistArt(
  db: ArtDb,
  companyId: string,
  table: ArtTable,
  id: string | undefined,
  input: Record<string, unknown>,
): Promise<ArtRow> {
  const values = cleanArt(table, input);
  if (!id)
    Object.assign(
      values,
      Object.fromEntries(
        Object.entries(ART_DEFAULTS[table] ?? {}).filter(([k]) => values[k] === undefined),
      ),
    );
  const q = id
    ? db.from(table).update(values).eq("company_id", companyId).eq("id", id)
    : db.from(table).insert({ ...values, company_id: companyId });
  const { data, error } = await q.select("*").single();
  if (error) throw new Error(friendlyArtError(error));
  return data as ArtRow;
}
