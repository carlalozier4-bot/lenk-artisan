import {
  AUTO_DEFAULTS,
  AUTO_FIELDS,
  DEFAULT_AUTO_SETTINGS,
  WARRANTY_MONTHS,
  type AutoCell,
  type AutoKey,
  type AutoRow,
  type AutoSettings,
  type AutoTable,
} from "./auto";

/* Accès non typé aux tables auto_* (types Supabase à régénérer) ; colonnes filtrées par AUTO_FIELDS. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- voir ci-dessus
export type AutoDb = { from: (t: string) => any };

type Values = Partial<Record<AutoKey, AutoCell>>;

/** Convertit les valeurs du formulaire selon le type de chaque champ ; ignore toute colonne non déclarée. */
export function cleanAuto(table: AutoTable, input: Record<string, unknown>): Values {
  const out: Record<string, AutoCell> = {};
  for (const f of AUTO_FIELDS[table]) {
    if (!(f.key in input)) continue;
    const raw = input[f.key];
    const empty = raw === null || raw === undefined || raw === "";
    let v: AutoCell;
    switch (f.kind) {
      case "number":
      case "money":
        v = empty ? null : Number(String(raw).replace(/\s/g, "").replace(",", "."));
        if (v !== null && !Number.isFinite(v)) throw new Error(`${f.label} : nombre invalide.`);
        if (v !== null && v < 0)
          throw new Error(`${f.label} : la valeur ne peut pas être négative.`);
        if (v !== null && f.kind === "number") v = Math.round(v);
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
      default:
        v = empty ? (f.kind === "ref" ? null : "") : String(raw).trim();
    }
    if (f.key === "plate" && typeof v === "string") v = v.toUpperCase();
    if (f.key === "vin" && typeof v === "string") {
      v = v.toUpperCase().replace(/\s/g, "");
      if (v && !/^[A-HJ-NPR-Z0-9]{17}$/.test(v))
        throw new Error("Numéro VIN : 17 caractères, lettres I, O et Q exclues.");
    }
    if (f.required && (v === null || v === "")) throw new Error(`${f.label} est obligatoire.`);
    const fallback = AUTO_DEFAULTS[table]?.[f.key];
    if (v === null && fallback !== undefined) v = fallback;
    out[f.key] = v;
  }
  return out as Values;
}

/** Messages lisibles pour les contraintes de la base. */
export function friendlyAutoError(e: { message: string; code?: string }): string {
  if (e.code === "23505") return "Cette référence existe déjà.";
  if (e.code === "23503")
    return "Ce véhicule est lié à une vente : annulez la vente plutôt que de supprimer le véhicule.";
  if (e.message.includes("sale_date") || e.message.includes("auto_vehicles_check"))
    return "La date de vente doit être après la date d'entrée.";
  return e.message;
}

const must = <T>(r: { data: T; error: { message: string; code?: string } | null }): T => {
  if (r.error) throw new Error(friendlyAutoError(r.error));
  return r.data;
};

const D = DEFAULT_AUTO_SETTINGS;
const num = (v: unknown, d: number) => (v === null || v === undefined ? d : Number(v));

export async function readAutoSettings(db: AutoDb, companyId: string): Promise<AutoSettings> {
  const row = must(
    await db.from("auto_settings").select("*").eq("company_id", companyId).maybeSingle(),
  ) as Partial<Record<keyof AutoSettings, unknown>> | null;
  // En franchise de TVA (statut de l'entreprise), pas de TVA sur la marge, quel que soit le réglage.
  const co = (await db.from("companies").select("tva_regime").eq("id", companyId).maybeSingle())
    .data as { tva_regime?: string | null } | null;
  const franchise = co?.tva_regime === "franchise";
  if (!row) return { ...DEFAULT_AUTO_SETTINGS, vat_on_margin: !franchise };
  return {
    trade_name: String(row.trade_name ?? ""),
    police_receipt: String(row.police_receipt ?? ""),
    showroom_address: String(row.showroom_address ?? ""),
    siv_fee: Number(row.siv_fee ?? 90),
    vat_on_margin: !franchise && row.vat_on_margin !== false,
    urssaf_rate: Number(row.urssaf_rate ?? 0.123),
    cfp_rate: Number(row.cfp_rate ?? 0.001),
    stock_alert_days: Number(row.stock_alert_days ?? 60),
    rotation_target_days: Number(row.rotation_target_days ?? 45),
    cash_limit: Number(row.cash_limit ?? 1000),
    quote_validity_days: Number(row.quote_validity_days ?? 15),
    legal_mention: String(row.legal_mention ?? DEFAULT_AUTO_SETTINGS.legal_mention),
    rate_mech_t1: num(row.rate_mech_t1, D.rate_mech_t1),
    rate_mech_t2: num(row.rate_mech_t2, D.rate_mech_t2),
    rate_mech_t3: num(row.rate_mech_t3, D.rate_mech_t3),
    rate_body: num(row.rate_body, D.rate_body),
    rate_paint: num(row.rate_paint, D.rate_paint),
    paint_ingredients_rate: num(row.paint_ingredients_rate, D.paint_ingredients_rate),
    garage_vat_rate: num(row.garage_vat_rate, D.garage_vat_rate),
    appointment_minutes: num(row.appointment_minutes, D.appointment_minutes),
    opening_hours: String(row.opening_hours ?? D.opening_hours),
    reminder_email: row.reminder_email !== false,
    reminder_sms: row.reminder_sms === true,
  };
}

async function party(db: AutoDb, companyId: string, id: AutoCell) {
  if (!id) return null;
  return must(
    await db
      .from("auto_parties")
      .select("name,id_document,city")
      .eq("company_id", companyId)
      .eq("id", id)
      .maybeSingle(),
  ) as { name: string; id_document: string; city: string } | null;
}

/** Complète les valeurs déduites (identité du vendeur, prix, forfait SIV, durée de garantie) puis enregistre. */
export async function persistAuto(
  db: AutoDb,
  companyId: string,
  table: AutoTable,
  id: string | undefined,
  input: Record<string, unknown>,
): Promise<AutoRow> {
  const v = cleanAuto(table, input);
  if (table === "auto_vehicles") {
    if (!String(v.supplier_identity ?? "").trim() && v.supplier_id) {
      const p = await party(db, companyId, v.supplier_id);
      if (p) v.supplier_identity = p.id_document ? `${p.name} (${p.id_document})` : p.name;
    }
  }
  if (table === "auto_sales") {
    if (v.vehicle_price === null || v.vehicle_price === undefined) {
      const car = must(
        await db
          .from("auto_vehicles")
          .select("asking_price,sale_price")
          .eq("company_id", companyId)
          .eq("id", v.vehicle_id)
          .maybeSingle(),
      ) as { asking_price: number | null; sale_price: number | null } | null;
      if (!car) throw new Error("Véhicule introuvable.");
      v.vehicle_price = Number(car.sale_price ?? car.asking_price ?? 0);
      if (!v.vehicle_price)
        throw new Error("Indiquez le prix du véhicule (aucun prix affiché sur sa fiche).");
    }
    if (v.siv_fee === null || v.siv_fee === undefined)
      v.siv_fee =
        v.op_type === "Bon de commande" ||
        v.op_type === "Vente VO" ||
        v.op_type === "Facture frais SIV"
          ? (await readAutoSettings(db, companyId)).siv_fee
          : 0;
    if (!String(v.buyer_name ?? "").trim() && v.buyer_id) {
      const p = await party(db, companyId, v.buyer_id);
      if (p) v.buyer_name = p.city ? `${p.name} (${p.city})` : p.name;
    }
  }
  // Nom affiché repris du fichier des tiers si laissé vide.
  for (const [ref, label] of [
    ["depositor_id", "depositor_name"],
    ["customer_id", "customer_name"],
    ["client_id", "client_name"],
  ] as const) {
    if (ref in v && !String(v[label] ?? "").trim() && v[ref]) {
      const p = await party(db, companyId, v[ref] ?? null);
      if (p) v[label] = p.name;
    }
  }
  if (table === "auto_consignments" && !v.ends_on && v.signed_on) {
    const d = new Date(`${String(v.signed_on)}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + 3);
    v.ends_on = d.toISOString().slice(0, 10);
  }
  if (table === "auto_listings" && (v.price === null || v.price === undefined) && v.vehicle_id) {
    const car = must(
      await db
        .from("auto_vehicles")
        .select("asking_price")
        .eq("company_id", companyId)
        .eq("id", v.vehicle_id)
        .maybeSingle(),
    ) as { asking_price: number | null } | null;
    v.price = car?.asking_price ?? null;
  }
  if (
    (table === "auto_consignments" || table === "auto_mandates") &&
    v.commission_mode === "Pourcentage" &&
    Number(v.commission_value) > 100
  )
    throw new Error("Commission en pourcentage : entre 0 et 100.");
  if (table === "auto_mandates" && v.fee_mode === "Pourcentage" && Number(v.fee_value) > 100)
    throw new Error("Honoraires en pourcentage : entre 0 et 100.");
  if (table === "auto_warranties" && (v.months === null || v.months === undefined))
    v.months = WARRANTY_MONTHS[String(v.kind)] ?? 3;

  if (table === "auto_customer_vehicles" && v.client_id) {
    const p = await party(db, companyId, v.client_id);
    if (p) v.client_name = p.name;
  }
  if (table === "auto_rentals" && (v.daily_rate === null || v.daily_rate === undefined)) {
    const car = must(
      await db
        .from("auto_garage_cars")
        .select("daily_rate")
        .eq("company_id", companyId)
        .eq("id", v.car_id)
        .maybeSingle(),
    ) as { daily_rate: number | null } | null;
    v.daily_rate = Number(car?.daily_rate ?? 0);
  }
  if (table === "auto_loans" && v.status === "Rendu" && !v.back_on)
    v.back_on = new Date().toISOString().slice(0, 10);

  const q = id
    ? db.from(table).update(v).eq("company_id", companyId).eq("id", id)
    : db.from(table).insert({ ...v, company_id: companyId });
  const row = must(await q.select("*").single()) as AutoRow;

  // Véhicule de courtoisie / location : son statut suit le prêt ou la location en cours ; le compteur suit le retour.
  if ((table === "auto_loans" || table === "auto_rentals") && row.car_id) {
    const out =
      table === "auto_loans"
        ? row.status === "En cours"
          ? "Prêté"
          : "Disponible"
        : row.status === "En cours"
          ? "Loué"
          : "Disponible";
    const patch: Record<string, unknown> = { status: out };
    if (typeof row.km_in === "number" && out === "Disponible") patch["mileage"] = row.km_in;
    must(
      await db
        .from("auto_garage_cars")
        .update(patch)
        .eq("company_id", companyId)
        .eq("id", row.car_id)
        .neq("status", "Immobilisé"),
    );
  }

  // Vente payée avec garantie : la garantie est ouverte d'office (une seule par véhicule et type).
  if (
    table === "auto_sales" &&
    row.op_type === "Vente VO" &&
    row.status === "Payée" &&
    row.warranty
  ) {
    const exists = must(
      await db
        .from("auto_warranties")
        .select("id")
        .eq("company_id", companyId)
        .eq("vehicle_id", row.vehicle_id)
        .eq("kind", row.warranty),
    ) as unknown[];
    if (!exists.length && (WARRANTY_MONTHS[String(row.warranty)] ?? 0) > 0)
      must(
        await db.from("auto_warranties").insert({
          company_id: companyId,
          vehicle_id: row.vehicle_id,
          kind: row.warranty,
          starts_on: row.sold_on,
          months: WARRANTY_MONTHS[String(row.warranty)],
        }),
      );
  }
  return row;
}
