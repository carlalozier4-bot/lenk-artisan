/**
 * LENK OS Immo : règles de la mise en location et de la gestion locative. Fonctions pures, partagées entre le serveur,
 * l'écran et les tests. Les plafonds et délais légaux sont ceux en vigueur en 2026 : à faire valider par votre juriste.
 */
import type { ImmoAlert, Row } from "./immo";

const num = (v: unknown) => Number(v ?? 0) || 0;
export const r2 = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;

export const ZONES = ["Zone très tendue", "Zone tendue", "Autre zone"] as const;
export type Zone = (typeof ZONES)[number];
/** Plafonds des honoraires imputables au locataire, en € TTC par m² habitable (baux signés à compter du 1er janvier 2026). */
export const TENANT_FEE_CAP_PER_M2: Record<Zone, number> = {
  "Zone très tendue": 12.1,
  "Zone tendue": 10.09,
  "Autre zone": 8.07,
};
/** Plafond de l'état des lieux d'entrée à la charge du locataire, en € TTC par m² (toutes zones). */
export const INSPECTION_CAP_PER_M2 = 3.03;

export const PROPERTY_STATUSES = ["Loué", "À louer", "Vacant", "Travaux", "Sorti du parc"] as const;
export const LEASE_STATUSES = ["En cours", "Préavis donné", "Terminé"] as const;
export const APPLICANT_STATUSES = [
  "Dossier reçu",
  "Dossier complet",
  "Visite faite",
  "Accepté",
  "Refusé",
  "Désisté",
] as const;

/** Honoraires maximum que l'agence peut demander au locataire (visite, dossier, bail) et pour l'état des lieux. */
export function tenantFeeCaps(surface: number, zone: Zone) {
  const s = Math.max(0, surface);
  return {
    bail: r2(s * TENANT_FEE_CAP_PER_M2[zone]),
    edl: r2(s * INSPECTION_CAP_PER_M2),
  };
}

/** Dépôt de garantie maximum : 1 mois de loyer hors charges (vide) ou 2 mois (meublé). */
export const maxDeposit = (rentHc: number, furnished: boolean) => r2(rentHc * (furnished ? 2 : 1));

export function addMonthsIso(iso: string, months: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/** Date limite de restitution du dépôt : 1 mois si l'état des lieux de sortie est conforme, 2 mois sinon. */
export const depositDeadline = (exitOn: string, conforming: boolean) =>
  addMonthsIso(exitOn, conforming ? 1 : 2);

/** Loyer révisé = loyer × IRL du trimestre de référence ÷ IRL du même trimestre un an plus tôt. */
export function revisedRent(rent: number, oldIndex: number, newIndex: number): number {
  if (!(oldIndex > 0) || !(newIndex > 0)) throw new Error("Indices IRL invalides");
  return r2((rent * newIndex) / oldIndex);
}

/** Premier jour du mois (AAAA-MM-01) d'une date ou d'un mois AAAA-MM. */
export const monthStart = (v: string) => `${v.slice(0, 7)}-01`;
const daysInMonth = (period: string) => {
  const d = new Date(`${monthStart(period)}T00:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
};

type LeaseLike = {
  start_on?: unknown;
  end_on?: unknown;
  exit_on?: unknown;
  status?: unknown;
  rent_hc?: unknown;
  charges?: unknown;
  payment_day?: unknown;
};

/**
 * Montants à appeler pour un mois : loyer et charges au prorata des jours d'occupation le mois d'entrée et le mois de sortie.
 * Renvoie null si le bail n'est pas en cours ce mois-là.
 */
export function rentCallAmounts(lease: LeaseLike, period: string) {
  const p = monthStart(period),
    n = daysInMonth(p);
  const first = p,
    last = `${p.slice(0, 7)}-${String(n).padStart(2, "0")}`;
  const start = String(lease.start_on ?? "").slice(0, 10);
  const end = String(lease.exit_on || lease.end_on || "").slice(0, 10);
  if (!start || start > last) return null;
  if (end && end < first) return null;
  const from = start > first ? Number(start.slice(8, 10)) : 1;
  const to = end && end < last ? Number(end.slice(8, 10)) : n;
  const days = to - from + 1;
  if (days <= 0) return null;
  const ratio = days === n ? 1 : days / n;
  return {
    rent_hc: r2(num(lease.rent_hc) * ratio),
    charges: r2(num(lease.charges) * ratio),
    prorata: ratio < 1,
  };
}

/** Échéance d'un appel de loyer (jour de paiement du bail dans le mois de la période). */
export const dueDate = (period: string, paymentDay: unknown) =>
  `${period.slice(0, 7)}-${String(Math.min(28, Math.max(1, num(paymentDay) || 5))).padStart(2, "0")}`;

export type CallStatus = "Payé" | "Partiel" | "En retard" | "À encaisser";
export function callStatus(
  call: { amount_due?: unknown; amount_paid?: unknown; period?: unknown },
  paymentDay: unknown,
  today: string,
): CallStatus {
  const due = num(call.amount_due),
    paid = num(call.amount_paid);
  if (due > 0 && paid >= due) return "Payé";
  if (due === 0) return "Payé";
  const late = today > dueDate(String(call.period ?? ""), paymentDay);
  if (late) return "En retard";
  return paid > 0 ? "Partiel" : "À encaisser";
}

export const DEFAULT_RENT_CALL_DAY = 26;
/** Mois suivant un mois AAAA-MM (renvoyé en AAAA-MM-01). */
export const nextMonthStart = (v: string) => `${addMonthsIso(monthStart(v), 1).slice(0, 7)}-01`;
/**
 * Mois pour lesquels l'appel de loyer doit exister aujourd'hui : à partir du jour choisi par l'agence (26 par défaut),
 * l'appel du mois SUIVANT est créé pour tous les baux, une seule fois par mois (jamais de doublon). Un bail entré dans le mois
 * en cours reçoit aussi son appel du mois en cours (prorata).
 */
export function rentCallPeriods(
  today: string,
  callDay: unknown,
): { next: string | null; currentForNew: string } {
  const day = Math.min(28, Math.max(1, num(callDay) || DEFAULT_RENT_CALL_DAY));
  return {
    next: Number(today.slice(8, 10)) >= day ? nextMonthStart(today) : null,
    currentForNew: monthStart(today),
  };
}

/** Baux en cours pour lesquels il manque l'appel de loyer du mois. */
export function leasesMissingCall(leases: Row[], calls: Row[], period: string): Row[] {
  const p = monthStart(period);
  const have = new Set(
    calls.filter((c) => String(c.period).slice(0, 10) === p).map((c) => String(c.lease_id)),
  );
  return leases.filter(
    (l) => l.status !== "Terminé" && !have.has(l.id) && rentCallAmounts(l, p) !== null,
  );
}

export type StatementLine = {
  propertyId: string;
  propertyRef: string;
  address: string;
  collected: number;
  fees: number;
  expenses: number;
  net: number;
};
/**
 * Compte rendu de gestion d'un propriétaire pour un mois : sommes encaissées, honoraires de gestion TTC
 * (taux du bien × encaissé) et dépenses avancées par l'agence, d'où le montant à reverser.
 */
export function ownerStatement(input: {
  owner: string;
  month: string;
  properties: Row[];
  leases: Row[];
  calls: Row[];
  expenses: Row[];
}) {
  const m = input.month.slice(0, 7);
  const props = input.properties.filter((p) => p.owner_name === input.owner);
  const lines: StatementLine[] = props.map((p) => {
    const leaseIds = new Set(input.leases.filter((l) => l.property_id === p.id).map((l) => l.id));
    const collected = r2(
      input.calls
        .filter((c) => leaseIds.has(String(c.lease_id)) && String(c.paid_on ?? "").startsWith(m))
        .reduce((s, c) => s + num(c.amount_paid), 0),
    );
    const fees = r2(collected * num(p.management_fee_rate));
    const expenses = r2(
      input.expenses
        .filter((e) => e.property_id === p.id && String(e.spent_on).startsWith(m))
        .reduce((s, e) => s + num(e.amount), 0),
    );
    return {
      propertyId: p.id,
      propertyRef: String(p.ref ?? ""),
      address: [p.address, p.city].filter(Boolean).join(", "),
      collected,
      fees,
      expenses,
      net: r2(collected - fees - expenses),
    };
  });
  const sum = (k: "collected" | "fees" | "expenses" | "net") =>
    r2(lines.reduce((s, l) => s + l[k], 0));
  return {
    lines,
    collected: sum("collected"),
    fees: sum("fees"),
    expenses: sum("expenses"),
    net: sum("net"),
  };
}

const daysFrom = (iso: string, today: Date) =>
  Math.round(
    (new Date(`${iso.slice(0, 10)}T00:00:00Z`).getTime() -
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) /
      DAY,
  );
const fr = (d: unknown) =>
  d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("fr-FR") : "";
const monthLabel = (iso: unknown) =>
  new Date(`${String(iso).slice(0, 7)}-01T12:00:00`).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });

/** Alertes de la location : loyers impayés, révisions IRL, fins de bail, dépôts à restituer, états des lieux d'entrée manquants. */
export function rentalAlerts(
  d: { properties?: Row[]; leases?: Row[]; rentCalls?: Row[]; inspections?: Row[] },
  today: Date,
): ImmoAlert[] {
  const out: ImmoAlert[] = [];
  const iso = today.toISOString().slice(0, 10);
  const props = new Map((d.properties ?? []).map((p) => [p.id, p]));
  const leases = new Map((d.leases ?? []).map((l) => [l.id, l]));
  const who = (l: Row) =>
    `${l.tenant_name ?? "Locataire"} (${props.get(String(l.property_id))?.address ?? "bien"})`;

  for (const c of d.rentCalls ?? []) {
    const l = leases.get(String(c.lease_id));
    if (!l) continue;
    if (callStatus(c, l.payment_day, iso) !== "En retard") continue;
    const late = -daysFrom(dueDate(String(c.period), l.payment_day), today);
    if (late < 5) continue;
    out.push({
      id: `lp-${c.id}`,
      level: late >= 20 ? "danger" : "warning",
      title: `Loyer impayé : ${l.tenant_name}`,
      detail: `${monthLabel(c.period)} : ${r2(num(c.amount_due) - num(c.amount_paid)).toLocaleString("fr-FR")} € restent dus depuis ${late} jours. Relancer le locataire.`,
      url: "/loyers",
    });
  }
  for (const l of d.leases ?? []) {
    if (l.status === "Terminé") {
      const exit = String(l.exit_on ?? "");
      if (exit && !l.deposit_returned_on) {
        const insp = (d.inspections ?? []).find((i) => i.lease_id === l.id && i.kind === "Sortie");
        const limit = depositDeadline(exit, insp ? Boolean(insp.conforming) : true);
        const left = daysFrom(limit, today);
        if (left <= 15)
          out.push({
            id: `ld-${l.id}`,
            level: left < 0 ? "danger" : "warning",
            title: `Dépôt de garantie à restituer : ${l.tenant_name}`,
            detail:
              left < 0
                ? `Délai légal dépassé depuis le ${fr(limit)} : le dépôt est majoré de 10 % du loyer mensuel hors charges par mois de retard commencé (art. 22 loi du 6 juillet 1989).`
                : `À restituer avant le ${fr(limit)}.`,
            url: "/baux",
          });
      }
      continue;
    }
    if (l.next_revision_on) {
      const left = daysFrom(String(l.next_revision_on), today);
      if (left <= 30)
        out.push({
          id: `lr-${l.id}`,
          level: left < 0 ? "warning" : "info",
          title: `Révision du loyer : ${l.tenant_name}`,
          detail: `Date anniversaire du bail le ${fr(l.next_revision_on)} : appliquer la révision IRL (elle n'est pas rétroactive au-delà d'un an).`,
          url: "/baux",
        });
    }
    if (l.end_on && l.status === "En cours") {
      const left = daysFrom(String(l.end_on), today);
      if (left >= 0 && left <= 90)
        out.push({
          id: `le-${l.id}`,
          level: "info",
          title: `Bail de ${l.tenant_name} : fin le ${fr(l.end_on)}`,
          detail: `Dans ${left} jours : renouvellement ou congé à anticiper pour ${who(l)}.`,
          url: "/baux",
        });
    }
    if (l.end_on && l.status === "En cours" && !l.notice_given_on) {
      const p = props.get(String(l.property_id));
      const lastDay = addMonthsIso(String(l.end_on), p?.furnished ? -3 : -6);
      const left = daysFrom(lastDay, today);
      if (left <= 30 && daysFrom(String(l.end_on), today) >= 0)
        out.push({
          id: `lc-${l.id}`,
          level: left < 0 ? "warning" : "info",
          title: `Congé bailleur : ${l.tenant_name}`,
          detail:
            left < 0
              ? `Le délai pour donner congé à l'échéance du ${fr(l.end_on)} est passé (${fr(lastDay)}) : le bail sera reconduit sauf accord du locataire. ${who(l)}.`
              : `Dernier jour pour notifier un congé (reprise, vente, motif sérieux) : ${fr(lastDay)}. Sinon le bail est reconduit. ${who(l)}.`,
          url: "/baux",
        });
    }
    if (l.status === "En cours" && l.insurance_until) {
      const left = daysFrom(String(l.insurance_until), today);
      if (left <= 60)
        out.push({
          id: `la-${l.id}`,
          level: left < 0 ? "warning" : "info",
          title: `Assurance habitation : ${l.tenant_name}`,
          detail:
            left < 0
              ? `L'attestation a expiré le ${fr(l.insurance_until)} : réclamer la nouvelle attestation au locataire (obligation légale, art. 7 g de la loi de 1989).`
              : `L'attestation expire le ${fr(l.insurance_until)} : demander son renouvellement. ${who(l)}.`,
          url: "/baux",
        });
    }
    if (l.start_on && String(l.start_on) <= iso) {
      const has = (d.inspections ?? []).some((i) => i.lease_id === l.id && i.kind === "Entrée");
      if (!has)
        out.push({
          id: `li-${l.id}`,
          level: "warning",
          title: `État des lieux d'entrée manquant : ${l.tenant_name}`,
          detail: `Sans état des lieux d'entrée, le dépôt de garantie sera difficile à retenir. ${who(l)}.`,
          url: "/etats-des-lieux",
        });
    }
  }
  return out;
}

const norm = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ");

export type RentMatchProposal = {
  transactionId: string;
  callId: string;
  label: string;
  bookedOn: string;
  amount: number;
  tenant: string;
  period: string;
  confidence: "forte" | "moyenne";
};

/**
 * Propose, pour chaque virement reçu non traité, l'appel de loyer correspondant : nom du locataire dans le libellé et/ou montant
 * égal au reste dû. « forte » = nom + montant ; « moyenne » = nom seul, ou montant seul quand un seul appel correspond.
 * Aucun encaissement n'est enregistré sans validation.
 */
export function matchRentTransactions(input: {
  transactions: { id: string; booked_on: string; label: string; amount_ttc: unknown }[];
  calls: {
    id: string;
    lease_id: string;
    period: string;
    amount_due: unknown;
    amount_paid: unknown;
  }[];
  leases: { id: string; tenant_name: string }[];
  handledTransactionIds: Set<string>;
}): RentMatchProposal[] {
  const lease = new Map(input.leases.map((l) => [l.id, l]));
  const open = input.calls.filter((c) => num(c.amount_due) - num(c.amount_paid) > 0.004);
  const scored: (RentMatchProposal & { score: number })[] = [];
  for (const t of input.transactions) {
    const amt = num(t.amount_ttc);
    if (amt <= 0 || input.handledTransactionIds.has(t.id)) continue;
    const label = norm(t.label);
    // Un virement ne peut payer qu'un loyer dont le mois est commencé (ou presque : 10 jours d'avance).
    const cands = open.filter((c) => t.booked_on >= addDaysIso(monthStart(c.period), -10));
    const hits = cands
      .map((c) => {
        const tenant = lease.get(c.lease_id)?.tenant_name ?? "";
        const words = norm(tenant)
          .split(" ")
          .filter((w) => w.length >= 3);
        const nameHit = words.some((w) => label.includes(w));
        const amountHit = Math.abs(num(c.amount_due) - num(c.amount_paid) - amt) < 0.011;
        return { c, tenant, nameHit, amountHit, score: (nameHit ? 3 : 0) + (amountHit ? 2 : 0) };
      })
      .filter((h) => h.score > 0);
    const amountOnly = hits.filter((h) => !h.nameHit);
    const usable = hits.filter((h) => h.nameHit || amountOnly.length === 1);
    usable.sort(
      (a, b) => b.score - a.score || String(a.c.period).localeCompare(String(b.c.period)),
    );
    const best = usable[0];
    if (!best) continue;
    scored.push({
      transactionId: t.id,
      callId: best.c.id,
      label: t.label,
      bookedOn: t.booked_on,
      amount: amt,
      tenant: best.tenant,
      period: String(best.c.period).slice(0, 10),
      confidence: best.nameHit && best.amountHit ? "forte" : "moyenne",
      score: best.score,
    });
  }
  const used = new Set<string>(),
    out: RentMatchProposal[] = [];
  for (const p of scored.sort((a, b) => b.score - a.score)) {
    if (used.has(p.callId)) continue;
    used.add(p.callId);
    const { score: _s, ...rest } = p;
    out.push(rest);
  }
  return out.sort((a, b) => b.bookedOn.localeCompare(a.bookedOn));
}

const addDaysIso = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
