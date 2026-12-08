/**
 * LENK OS Automobile, volet Garage : calculs purs partagés entre le serveur et l'écran
 * (lignes et totaux de devis, taux horaires, rendez-vous des deux ateliers, heure de Paris).
 */
import type { AutoSettings } from "./auto";

export type Workshop = "Mécanique" | "Carrosserie";
export const WORKSHOPS: readonly Workshop[] = ["Mécanique", "Carrosserie"];

/* ───────────── Devis ───────────── */

export type LineKind = "mo" | "piece" | "peinture" | "ingredients" | "forfait";
export type RateCode = "T1" | "T2" | "T3" | "Carrosserie" | "Peinture";
export type QuoteLine = {
  kind: LineKind;
  label: string;
  /** Référence pièce (fournisseur, OE). */
  ref?: string;
  /** Heures pour la main-d'œuvre, quantité sinon. */
  qty: number;
  /** Prix unitaire HT (taux horaire pour la main-d'œuvre). */
  unit_price: number;
  rate?: RateCode;
  /** Remise en % sur la ligne. */
  discount?: number;
};

export const LINE_KIND_LABEL: Record<LineKind, string> = {
  mo: "Main-d'œuvre",
  piece: "Pièce / fourniture",
  peinture: "Main-d'œuvre peinture",
  ingredients: "Ingrédients peinture",
  forfait: "Forfait",
};

export const RATE_LABEL: Record<RateCode, string> = {
  T1: "Mécanique T1 (courant)",
  T2: "Mécanique T2 (technique)",
  T3: "Mécanique T3 (haute technicité)",
  Carrosserie: "Tôlerie / carrosserie",
  Peinture: "Peinture",
};
export const RATES_FOR: Record<Workshop, RateCode[]> = {
  Mécanique: ["T1", "T2", "T3"],
  Carrosserie: ["Carrosserie", "Peinture", "T1"],
};

type Rates = Pick<
  AutoSettings,
  | "rate_mech_t1"
  | "rate_mech_t2"
  | "rate_mech_t3"
  | "rate_body"
  | "rate_paint"
  | "paint_ingredients_rate"
>;
/** Taux horaire HT réglé par le dirigeant dans les paramètres. */
export function rateFor(s: Rates, code: RateCode): number {
  return {
    T1: s.rate_mech_t1,
    T2: s.rate_mech_t2,
    T3: s.rate_mech_t3,
    Carrosserie: s.rate_body,
    Peinture: s.rate_paint,
  }[code];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const pos = (n: unknown) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

/** Montant HT d'une ligne, remise déduite. */
export function lineTotal(l: QuoteLine): number {
  const d = Math.min(100, pos(l.discount));
  return r2(pos(l.qty) * pos(l.unit_price) * (1 - d / 100));
}

export type QuoteTotals = {
  labour: number;
  parts: number;
  paint: number;
  ht: number;
  vat: number;
  ttc: number;
  hours: number;
};

/** Totaux d'un devis : main-d'œuvre, pièces, peinture (main-d'œuvre + ingrédients), HT, TVA, TTC. */
export function quoteTotals(lines: readonly QuoteLine[], vatRate: number): QuoteTotals {
  let labour = 0,
    parts = 0,
    paint = 0,
    hours = 0;
  for (const l of lines) {
    const t = lineTotal(l);
    if (l.kind === "mo") {
      labour += t;
      hours += pos(l.qty);
    } else if (l.kind === "peinture") {
      paint += t;
      hours += pos(l.qty);
    } else if (l.kind === "ingredients") paint += t;
    else parts += t;
  }
  const ht = r2(labour + parts + paint);
  const vat = r2(ht * Math.max(0, vatRate));
  return {
    labour: r2(labour),
    parts: r2(parts),
    paint: r2(paint),
    ht,
    vat,
    ttc: r2(ht + vat),
    hours,
  };
}

/** Ligne d'ingrédients peinture : heures de peinture du devis x taux ingrédients. Null si pas de peinture. */
export function ingredientsLine(lines: readonly QuoteLine[], s: Rates): QuoteLine | null {
  const h = lines.filter((l) => l.kind === "peinture").reduce((t, l) => t + pos(l.qty), 0);
  if (!h) return null;
  return {
    kind: "ingredients",
    label: `Ingrédients peinture (${h.toLocaleString("fr-FR")} h)`,
    qty: h,
    unit_price: s.paint_ingredients_rate,
  };
}

/** Nettoie les lignes reçues : types connus, nombres positifs, libellé obligatoire. */
export function cleanLines(input: unknown): QuoteLine[] {
  if (!Array.isArray(input)) return [];
  const kinds = Object.keys(LINE_KIND_LABEL);
  const rates = Object.keys(RATE_LABEL);
  return input.slice(0, 200).flatMap((x): QuoteLine[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const label = String(o["label"] ?? "")
      .trim()
      .slice(0, 300);
    if (!label || !kinds.includes(String(o["kind"]))) return [];
    const line: QuoteLine = {
      kind: o["kind"] as LineKind,
      label,
      qty: r2(pos(o["qty"])),
      unit_price: r2(pos(o["unit_price"])),
    };
    const ref = String(o["ref"] ?? "")
      .trim()
      .slice(0, 80);
    if (ref) line.ref = ref;
    if (rates.includes(String(o["rate"]))) line.rate = o["rate"] as RateCode;
    const d = Math.min(100, pos(o["discount"]));
    if (d) line.discount = d;
    return [line];
  });
}

/** Prestations courantes : temps indicatifs, à ajuster par le garage. */
export type Preset = { label: string; lines: Omit<QuoteLine, "unit_price">[] };
export const PRESETS: Record<Workshop, Preset[]> = {
  Mécanique: [
    {
      label: "Vidange + filtre à huile",
      lines: [
        {
          kind: "mo",
          label: "Vidange moteur et remplacement du filtre à huile",
          qty: 0.5,
          rate: "T1",
        },
        { kind: "piece", label: "Huile moteur (litres)", qty: 5 },
        { kind: "piece", label: "Filtre à huile", qty: 1 },
      ],
    },
    {
      label: "Révision constructeur",
      lines: [
        { kind: "mo", label: "Révision selon préconisations constructeur", qty: 1.5, rate: "T1" },
        { kind: "piece", label: "Huile moteur (litres)", qty: 5 },
        { kind: "piece", label: "Filtre à huile", qty: 1 },
        { kind: "piece", label: "Filtre à air", qty: 1 },
        { kind: "piece", label: "Filtre d'habitacle", qty: 1 },
      ],
    },
    {
      label: "Plaquettes de frein avant",
      lines: [
        { kind: "mo", label: "Remplacement des plaquettes de frein avant", qty: 1, rate: "T1" },
        { kind: "piece", label: "Jeu de plaquettes avant", qty: 1 },
      ],
    },
    {
      label: "Disques + plaquettes avant",
      lines: [
        { kind: "mo", label: "Remplacement disques et plaquettes avant", qty: 1.5, rate: "T1" },
        { kind: "piece", label: "Paire de disques avant", qty: 1 },
        { kind: "piece", label: "Jeu de plaquettes avant", qty: 1 },
      ],
    },
    {
      label: "Kit de distribution",
      lines: [
        {
          kind: "mo",
          label: "Remplacement du kit de distribution et de la pompe à eau",
          qty: 4,
          rate: "T2",
        },
        { kind: "piece", label: "Kit de distribution avec pompe à eau", qty: 1 },
        { kind: "piece", label: "Liquide de refroidissement (litres)", qty: 5 },
      ],
    },
    {
      label: "Embrayage",
      lines: [
        { kind: "mo", label: "Remplacement de l'embrayage", qty: 6, rate: "T2" },
        { kind: "piece", label: "Kit d'embrayage", qty: 1 },
      ],
    },
    {
      label: "Diagnostic électronique",
      lines: [{ kind: "mo", label: "Diagnostic électronique (valise)", qty: 1, rate: "T2" }],
    },
    {
      label: "Recharge climatisation",
      lines: [
        { kind: "mo", label: "Contrôle et recharge de la climatisation", qty: 0.75, rate: "T1" },
        { kind: "piece", label: "Gaz réfrigérant (grammes)", qty: 500 },
      ],
    },
    {
      label: "Pré-contrôle technique",
      lines: [
        { kind: "mo", label: "Pré-contrôle technique (points de sécurité)", qty: 0.5, rate: "T1" },
      ],
    },
  ],
  Carrosserie: [
    {
      label: "Pare-chocs : remplacement + peinture",
      lines: [
        { kind: "mo", label: "Dépose / repose du pare-chocs", qty: 1.5, rate: "Carrosserie" },
        { kind: "piece", label: "Pare-chocs", qty: 1 },
        { kind: "peinture", label: "Peinture du pare-chocs", qty: 2.5, rate: "Peinture" },
      ],
    },
    {
      label: "Débosselage sans peinture",
      lines: [
        { kind: "mo", label: "Débosselage sans peinture (DSP)", qty: 1, rate: "Carrosserie" },
      ],
    },
    {
      label: "Aile : réparation + peinture",
      lines: [
        {
          kind: "mo",
          label: "Réparation de l'aile (redressage, mastic)",
          qty: 2,
          rate: "Carrosserie",
        },
        { kind: "peinture", label: "Peinture de l'aile et raccords", qty: 3, rate: "Peinture" },
      ],
    },
    {
      label: "Portière : remplacement + peinture",
      lines: [
        {
          kind: "mo",
          label: "Dépose / repose de la portière et transfert des accessoires",
          qty: 2.5,
          rate: "Carrosserie",
        },
        { kind: "piece", label: "Portière nue", qty: 1 },
        { kind: "peinture", label: "Peinture de la portière", qty: 3, rate: "Peinture" },
      ],
    },
    {
      label: "Pare-brise",
      lines: [
        { kind: "mo", label: "Remplacement du pare-brise", qty: 1.5, rate: "Carrosserie" },
        { kind: "piece", label: "Pare-brise", qty: 1 },
        { kind: "piece", label: "Kit de collage", qty: 1 },
      ],
    },
    {
      label: "Rénovation des optiques",
      lines: [
        {
          kind: "mo",
          label: "Rénovation des phares (ponçage, vernis)",
          qty: 1,
          rate: "Carrosserie",
        },
      ],
    },
  ],
};

/** Transforme une prestation en lignes chiffrées avec les taux du garage (pièces à 0 € : prix à saisir). */
export function presetLines(p: Preset, s: Rates): QuoteLine[] {
  const lines: QuoteLine[] = p.lines.map((l) => ({
    ...l,
    unit_price: l.rate ? rateFor(s, l.rate) : 0,
  }));
  const ing = ingredientsLine(lines, s);
  return ing ? [...lines, ing] : lines;
}

/* ───────────── Rendez-vous ───────────── */

export type ApptLite = {
  id: string;
  workshop: string;
  starts_at: string;
  ends_at: string;
  status: string;
  customer_vehicle_id?: string | null;
  courtesy_car_id?: string | null;
  vehicle_label?: string | null;
  ref?: string | null;
};

const live = (a: ApptLite) => !["Annulé", "Absent"].includes(a.status);
const overlap = (a: ApptLite, b: ApptLite) =>
  Date.parse(a.starts_at) < Date.parse(b.ends_at) &&
  Date.parse(b.starts_at) < Date.parse(a.ends_at);

export type Conflict = { a: ApptLite; b: ApptLite; reason: string };

/**
 * Conflits entre rendez-vous : un même véhicule client attendu au même moment dans les deux ateliers
 * (ou deux fois), ou un même véhicule de courtoisie prêté deux fois.
 */
export function conflicts(appts: readonly ApptLite[]): Conflict[] {
  const out: Conflict[] = [];
  const list = appts.filter(live);
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!,
        b = list[j]!;
      if (!overlap(a, b)) continue;
      if (a.customer_vehicle_id && a.customer_vehicle_id === b.customer_vehicle_id)
        out.push({
          a,
          b,
          reason:
            a.workshop === b.workshop
              ? `Le véhicule ${a.vehicle_label || ""} a deux rendez-vous ${a.workshop.toLowerCase()} en même temps.`
              : `Le véhicule ${a.vehicle_label || ""} est attendu en même temps en mécanique et en carrosserie.`,
        });
      if (a.courtesy_car_id && a.courtesy_car_id === b.courtesy_car_id)
        out.push({
          a,
          b,
          reason: "Le même véhicule de courtoisie est prévu pour deux clients en même temps.",
        });
    }
  return out;
}

/** Rendez-vous à rappeler maintenant : dans les 24 h, pris plus de 24 h à l'avance, pas encore rappelés. */
export function needsReminder(
  a: {
    starts_at: string;
    created_at: string;
    status: string;
    reminder_sent_at: string | null;
    client_email: string;
  },
  now: number,
): boolean {
  const start = Date.parse(a.starts_at);
  return (
    !a.reminder_sent_at &&
    a.client_email.includes("@") &&
    ["Confirmé", "Demandé"].includes(a.status) &&
    start > now + 2 * 3_600_000 &&
    start <= now + 24 * 3_600_000 &&
    start - Date.parse(a.created_at) > 24 * 3_600_000
  );
}

/* ───────────── Heure de Paris (les créneaux sont saisis à l'heure locale du garage) ───────────── */

const TZ = "Europe/Paris";
const parts = (d: Date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  ) as Record<string, string>;

/** ISO → « AAAA-MM-JJTHH:MM » à l'heure de Paris (champ datetime-local). */
export function isoToParis(iso: string): string {
  const p = parts(new Date(iso));
  return `${p["year"]}-${p["month"]}-${p["day"]}T${p["hour"]}:${p["minute"]}`;
}

/** « AAAA-MM-JJTHH:MM » à l'heure de Paris → ISO (gère l'heure d'été). */
export function parisToIso(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) throw new Error("Date et heure invalides.");
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const want = Date.UTC(y, mo - 1, d, h, mi);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = parts(new Date(t));
    const seen = Date.UTC(+p["year"]!, +p["month"]! - 1, +p["day"]!, +p["hour"]!, +p["minute"]!);
    t += want - seen;
  }
  return new Date(t).toISOString();
}

/** Lundi (AAAA-MM-JJ, heure de Paris) de la semaine qui contient la date. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const parisToday = (now = new Date()) => isoToParis(now.toISOString()).slice(0, 10);
