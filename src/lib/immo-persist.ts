import {
  FIELDS,
  REF_PREFIX,
  STAGE_PROBABILITY,
  addMonths,
  feeFromScale,
  nextRef,
  type Cell,
  type FeeTier,
  type ImmoTable,
  type Row,
  type Values,
} from "./immo";
import { addMonthsIso, maxDeposit } from "./immo-rental";

/* Accès non typé aux tables immo_* (types Supabase à régénérer) ; colonnes filtrées par FIELDS. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- voir ci-dessus
export type ImmoDb = { from: (t: string) => any };

/** Convertit les valeurs du formulaire selon le type de chaque champ ; ignore toute colonne non déclarée. */
/** Colonnes « not null » avec une valeur par défaut en base : un champ laissé vide ne doit jamais y envoyer null. */
const NOT_NULL_DEFAULTS: Partial<Record<ImmoTable, Record<string, Cell>>> = {
  immo_negotiators: { retrocession_rate: 0.5, annual_target: 0, training_hours_done: 0 },
  immo_fee_scale: { min_price: 0 },
  immo_mandates: { taken_on: undefined as unknown as Cell, net_price: 0 },
  immo_opportunities: {
    entered_on: undefined as unknown as Cell,
    stage: 1,
    probability: 0.2,
    value_fai: 0,
    estimated_fee: 0,
  },
  immo_transactions: {
    act_date: undefined as unknown as Cell,
    amount: 0,
    fee_rate_ttc: 0,
    vat_rate: 0.2,
    retrocession_rate: 0,
  },
  immo_trips: { trip_date: undefined as unknown as Cell },
  immo_properties: { management_fee_rate: 0.07 },
  immo_leases: { rent_hc: 0, charges: 0, deposit: 0, payment_day: 5 },
  immo_property_expenses: { spent_on: undefined as unknown as Cell },
  immo_inspections: { done_on: undefined as unknown as Cell },
};

export function clean(table: ImmoTable, input: Record<string, unknown>, creating: boolean): Values {
  const out: Record<string, Cell> = {};
  for (const f of FIELDS[table]) {
    if (!(f.key in input)) continue;
    if (f.createOnly && !creating) continue;
    const raw = input[f.key];
    const empty = raw === null || raw === undefined || raw === "";
    let v: Cell;
    switch (f.kind) {
      case "number":
      case "money":
        v = empty ? null : Number(raw);
        break;
      case "percent":
        v = empty ? null : Number(raw) / 100;
        break;
      case "bool":
        v = raw === true || raw === "true" || raw === "on";
        break;
      case "date":
      case "ref":
      case "employee":
        v = empty ? null : String(raw);
        break;
      case "datetime":
        v = empty ? null : new Date(String(raw)).toISOString();
        break;
      case "select":
        v =
          f.key === "stage"
            ? empty
              ? 1
              : Number(String(raw).slice(0, 1))
            : empty
              ? ""
              : String(raw);
        break;
      default:
        v = empty ? "" : String(raw).trim();
    }
    if (typeof v === "number" && !Number.isFinite(v))
      throw new Error(`${f.label} : nombre invalide`);
    if (f.required && (v === null || v === "")) throw new Error(`${f.label} est obligatoire`);
    const defaults = NOT_NULL_DEFAULTS[table];
    if (v === null && defaults && f.key in defaults) {
      const d = defaults[f.key];
      // Date vide : à la création la base met la date du jour, en modification on garde l'ancienne valeur.
      if (d === undefined) continue;
      v = d;
    }
    out[f.key] = v;
  }
  return out as Values;
}

/**
 * Enregistre une ligne d'un module immobilier avec toutes les règles automatiques (numéro, barème, échéance,
 * probabilité, rétrocession, registre loi Hoguet). `forced` impose des valeurs (ex. le négociateur de l'espace collaborateur).
 * Le contrôle des droits est fait par l'appelant.
 */
export async function persistImmo(
  s: ImmoDb,
  companyId: string,
  table: ImmoTable,
  id: string | undefined,
  input: Record<string, unknown>,
  forced: Values = {},
): Promise<Row> {
  const creating = !id;
  const values = { ...clean(table, input, creating), ...forced };
  const t = table;

  // Numéro automatique.
  const prefix = REF_PREFIX[t];
  if (prefix && creating && !values.ref) {
    const { data: refs } = await s.from(t).select("ref").eq("company_id", companyId);
    values.ref = nextRef(
      prefix,
      ((refs ?? []) as { ref: string }[]).map((r) => r.ref),
    );
  }
  if (t === "immo_mandates") {
    if (values.fee_rate_ttc == null && values.fee_fixed_ttc == null) {
      const { data: scale } = await s
        .from("immo_fee_scale")
        .select("operation,min_price,max_price,rate_ttc,fixed_ttc")
        .eq("company_id", companyId);
      const op = String(values.mandate_type ?? "").includes("Location") ? "location" : "vente";
      const fee = feeFromScale((scale ?? []) as FeeTier[], Number(values.net_price ?? 0), op);
      if (fee) {
        values.fee_rate_ttc = fee.rate_ttc;
        values.fee_fixed_ttc = fee.fixed_ttc;
      }
    }
    if (creating && !values.expires_on && values.taken_on)
      values.expires_on = addMonths(String(values.taken_on), 3);
  }
  if (t === "immo_opportunities" && values.probability == null && typeof values.stage === "number")
    values.probability = STAGE_PROBABILITY[values.stage] ?? 0.2;
  if (t === "immo_transactions") {
    if (values.vat_rate == null) values.vat_rate = 0.2;
    if (values.retrocession_rate == null) {
      let rate = 0;
      if (values.negotiator_id) {
        const { data: n } = await s
          .from("immo_negotiators")
          .select("retrocession_rate")
          .eq("id", values.negotiator_id)
          .eq("company_id", companyId)
          .maybeSingle();
        rate = Number(n?.retrocession_rate ?? 0);
      }
      values.retrocession_rate = rate;
    }
  }
  if (t === "immo_leases") {
    const startOn = String(values.start_on ?? ""),
      endOn = String(values.end_on ?? "");
    if (startOn && endOn && endOn < startOn)
      throw new Error("La fin du bail ne peut pas précéder son début");
    if (values.property_id && values.deposit != null) {
      const { data: prop } = await s
        .from("immo_properties")
        .select("furnished")
        .eq("id", values.property_id)
        .eq("company_id", companyId)
        .maybeSingle();
      if (!prop) throw new Error("Bien introuvable");
      const cap = maxDeposit(Number(values.rent_hc ?? 0), Boolean(prop.furnished));
      if (Number(values.deposit) > cap)
        throw new Error(
          `Dépôt de garantie trop élevé : maximum ${cap.toLocaleString("fr-FR")} € (${prop.furnished ? "2 mois" : "1 mois"} de loyer hors charges).`,
        );
    }
    if (creating && !values.next_revision_on && startOn)
      values.next_revision_on = addMonthsIso(startOn, 12);
    if (values.notice_given_on && values.status === "En cours") values.status = "Préavis donné";
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Paris" });
    if (values.exit_on && String(values.exit_on) <= today) values.status = "Terminé";
  }
  if (t === "immo_hoguet_register" && !creating) {
    // Registre : seule la suite donnée peut être complétée (le verrou est aussi posé dans la base).
    for (const k of Object.keys(values) as (keyof Values)[])
      if (k !== "outcome" && k !== "outcome_on") delete values[k];
  }

  const result = creating
    ? await s
        .from(t)
        .insert({
          ...values,
          company_id: companyId,
          ...(t === "immo_hoguet_register" ? { order_no: 0 } : {}),
        })
        .select()
        .single()
    : await s.from(t).update(values).eq("id", id).eq("company_id", companyId).select().single();
  if (result.error) throw new Error(result.error.message);
  const row = result.data as Row;

  // Le statut du bien suit celui du bail : loué tant qu'un bail court, vacant après la sortie du locataire.
  if (t === "immo_leases" && row.property_id) {
    if (row.status === "Terminé") {
      const { data: others } = await s
        .from("immo_leases")
        .select("id")
        .eq("company_id", companyId)
        .eq("property_id", row.property_id)
        .neq("status", "Terminé")
        .neq("id", row.id)
        .limit(1);
      if (!others || others.length === 0)
        await s
          .from("immo_properties")
          .update({ status: "Vacant" })
          .eq("id", row.property_id)
          .eq("company_id", companyId)
          .in("status", ["Loué"]);
    } else {
      await s
        .from("immo_properties")
        .update({ status: "Loué" })
        .eq("id", row.property_id)
        .eq("company_id", companyId)
        .in("status", ["À louer", "Vacant"]);
    }
  }

  // Tout nouveau mandat est inscrit au registre des mandats (loi Hoguet).
  if (t === "immo_mandates" && creating) {
    let negotiatorLabel = "";
    if (row.negotiator_id) {
      const { data: n } = await s
        .from("immo_negotiators")
        .select("name,cci_attestation")
        .eq("id", row.negotiator_id)
        .maybeSingle();
      if (n) negotiatorLabel = n.cci_attestation ? `${n.name} (${n.cci_attestation})` : n.name;
    }
    const reg = await s.from("immo_hoguet_register").insert({
      company_id: companyId,
      order_no: 0,
      registered_on: row.taken_on,
      mandate_id: row.id,
      mandate_type: row.mandate_type,
      property_desc:
        [row.property_type, row.surface ? `${row.surface} m²` : ""].filter(Boolean).join(" ") ||
        String(row.ref),
      owner_name: row.seller_name || "—",
      property_address: [row.address, row.city].filter(Boolean).join(", "),
      net_price: row.net_price ?? 0,
      fee_ttc: row.fee_ttc ?? 0,
      negotiator_label: negotiatorLabel,
      expires_on: row.expires_on,
    });
    if (reg.error)
      throw new Error(
        `Mandat enregistré, mais inscription au registre impossible : ${reg.error.message}`,
      );
  }
  return row;
}
