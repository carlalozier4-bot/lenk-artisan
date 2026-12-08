/**
 * Vérification des papiers (négoce VO) : contrôles déterministes appliqués aux données lues par l'IA.
 * L'outil repère des signaux de fraude ; il ne certifie jamais qu'un document est authentique.
 */
import type { AutoRow } from "./auto";

export const DOC_KINDS = [
  "Carte grise (certificat d'immatriculation)",
  "Carte d'identité",
  "Passeport",
  "Permis de conduire",
  "Certificat de cession (Cerfa 15776)",
  "Certificat de situation administrative (non-gage)",
  "Procès-verbal de contrôle technique",
  "Facture d'achat",
  "Justificatif de domicile",
  "Kbis",
  "Autre",
] as const;
/** Requête limitée à ~6 Mo par la plateforme : l'écran réduit chaque photo (JPEG ~1 Mo) et convertit les PDF en images. */
export const MAX_DOC_FILES = 4;
export const MAX_DOC_DATA_URL = 1_300_000;
export type DocKind = (typeof DOC_KINDS)[number];

/** Ce que l'IA a lu sur un document (tous les champs facultatifs). */
export type ExtractedDoc = {
  kind: string;
  holder_name?: string;
  birth_date?: string;
  document_number?: string;
  expiry_date?: string;
  doc_date?: string;
  vin?: string;
  plate?: string;
  first_registration?: string;
  mileage?: number;
  mrz_lines?: string[];
  visual_flags?: string[];
  legible?: boolean;
};

export type Finding = { level: "danger" | "warning" | "info"; label: string; detail: string };

/* ───────────── MRZ (bande en bas des pièces d'identité) ───────────── */

const mrzValue = (c: string) =>
  c === "<"
    ? 0
    : c >= "0" && c <= "9"
      ? c.charCodeAt(0) - 48
      : c >= "A" && c <= "Z"
        ? c.charCodeAt(0) - 55
        : NaN;

/** Chiffre de contrôle OACI 9303 (pondérations 7, 3, 1). */
export function mrzCheckDigit(s: string): number {
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const v = mrzValue(s[i]!);
    if (Number.isNaN(v)) return -1;
    t += v * [7, 3, 1][i % 3]!;
  }
  return t % 10;
}

const digitOk = (field: string, check: string | undefined) =>
  check !== undefined &&
  (check === "<" ? field.replace(/</g, "") === "" : Number(check) === mrzCheckDigit(field));

export type MrzResult = { format: "TD1" | "TD3" | "CNI-FR" | "inconnu"; errors: string[] };

/** Vérifie les chiffres de contrôle d'une MRZ : passeport (TD3), carte au format carte bancaire (TD1), ancienne CNI française. */
export function checkMrz(lines: string[]): MrzResult {
  const L = lines.map((l) => l.toUpperCase().replace(/\s+/g, "")).filter(Boolean);
  const errors: string[] = [];
  const need = (ok: boolean, what: string) => {
    if (!ok) errors.push(what);
  };
  if (L.length === 2 && L[0]!.length === 44 && L[1]!.length === 44) {
    const b = L[1]!;
    need(digitOk(b.slice(0, 9), b[9]), "numéro du document");
    need(digitOk(b.slice(13, 19), b[19]), "date de naissance");
    need(digitOk(b.slice(21, 27), b[27]), "date d'expiration");
    need(digitOk(b.slice(0, 10) + b.slice(13, 20) + b.slice(21, 43), b[43]), "contrôle global");
    return { format: "TD3", errors };
  }
  if (L.length === 3 && L.every((l) => l.length === 30)) {
    const [a, b] = [L[0]!, L[1]!];
    need(digitOk(a.slice(5, 14), a[14]), "numéro du document");
    need(digitOk(b.slice(0, 6), b[6]), "date de naissance");
    need(digitOk(b.slice(8, 14), b[14]), "date d'expiration");
    need(
      digitOk(a.slice(5, 30) + b.slice(0, 7) + b.slice(8, 15) + b.slice(18, 29), b[29]),
      "contrôle global",
    );
    return { format: "TD1", errors };
  }
  if (L.length === 2 && L[0]!.length === 36 && L[1]!.length === 36 && L[0]!.startsWith("ID")) {
    const [a, b] = [L[0]!, L[1]!];
    need(digitOk(b.slice(0, 12), b[12]), "numéro de la carte");
    need(digitOk(b.slice(27, 33), b[33]), "date de naissance");
    need(digitOk(a + b.slice(0, 35), b[35]), "contrôle global");
    return { format: "CNI-FR", errors };
  }
  return { format: "inconnu", errors: [] };
}

/* ───────────── Formats véhicule ───────────── */

export const vinShapeOk = (v: string) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v.toUpperCase());
/** Plaque SIV (AA-123-AA, sans I, O ni U) ou ancienne plaque FNI (123 ABC 75). */
export const plateShapeOk = (p: string) => {
  const x = p.toUpperCase().replace(/\s+/g, " ").trim();
  return (
    /^[A-HJ-NP-TV-Z]{2}-?\d{3}-?[A-HJ-NP-TV-Z]{2}$/.test(x) ||
    /^\d{1,4} ?[A-Z]{1,3} ?(\d{2}|2A|2B|97\d)$/.test(x)
  );
};

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
const nameTokens = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((t) => t.length > 1);
/** Deux noms correspondent s'ils partagent au moins un mot (nom de famille) de 3 lettres ou plus. */
export const namesMatch = (a: unknown, b: unknown) => {
  const A = nameTokens(a).filter((t) => t.length >= 3),
    B = new Set(nameTokens(b));
  return A.length === 0 || B.size === 0 || A.some((t) => B.has(t));
};
const day = (v: unknown) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "";
const isId = (k: string) => /identit|passeport|permis/i.test(k);

/**
 * Compare les documents entre eux et avec la fiche du véhicule et du tiers enregistrés.
 * `today` : date du contrôle (AAAA-MM-JJ).
 */
export function crossCheck(
  docs: ExtractedDoc[],
  ctx: { vehicle?: AutoRow | undefined; party?: AutoRow | undefined; today: string },
): Finding[] {
  const out: Finding[] = [];
  const add = (level: Finding["level"], label: string, detail: string) =>
    out.push({ level, label, detail });

  for (const d of docs) {
    for (const f of d.visual_flags ?? []) add("warning", `${d.kind} : anomalie visuelle`, f);
    if (d.legible === false)
      add("warning", `${d.kind} : peu lisible`, "Demandez l'original ou une meilleure photo.");
    if (d.mrz_lines && d.mrz_lines.length) {
      const m = checkMrz(d.mrz_lines);
      if (m.errors.length)
        add(
          "danger",
          `${d.kind} : bande MRZ incohérente`,
          `Chiffre de contrôle faux : ${m.errors.join(", ")}. Signe fréquent de pièce modifiée (ou mauvaise lecture : vérifiez à l'œil).`,
        );
    }
    if (isId(d.kind) && day(d.expiry_date) && day(d.expiry_date) < ctx.today)
      add("warning", `${d.kind} expirée`, `Expirée le ${day(d.expiry_date)}.`);
    if (d.vin && !vinShapeOk(norm(d.vin)))
      add("danger", `${d.kind} : VIN invalide`, `« ${d.vin} » : 17 caractères, sans I, O ni Q.`);
    if (d.plate && !plateShapeOk(d.plate))
      add("warning", `${d.kind} : immatriculation au format inhabituel`, `« ${d.plate} ».`);
    if (/situation administrative|non-gage/i.test(d.kind) && day(d.doc_date)) {
      const age = (Date.parse(ctx.today) - Date.parse(day(d.doc_date))) / 86_400_000;
      if (age > 15)
        add(
          "warning",
          "Certificat de non-gage ancien",
          `Daté du ${day(d.doc_date)} : demandez-en un de moins de 15 jours sur HistoVec.`,
        );
    }
  }

  // Un même VIN, une même plaque, une même date de mise en circulation sur tous les documents.
  const same = (
    key: "vin" | "plate" | "first_registration",
    label: string,
    level: Finding["level"],
  ) => {
    const vals = docs
      .map((d) => ({ kind: d.kind, v: key === "first_registration" ? day(d[key]) : norm(d[key]) }))
      .filter((x) => x.v);
    const set = new Set(vals.map((x) => x.v));
    if (set.size > 1)
      add(
        level,
        `${label} différent(e) selon les documents`,
        vals.map((x) => `${x.kind} : ${x.v}`).join(" · "),
      );
    const rec = key === "first_registration" ? day(ctx.vehicle?.[key]) : norm(ctx.vehicle?.[key]);
    if (rec && vals.length && vals.some((x) => x.v !== rec))
      add(level, `${label} différent(e) de la fiche véhicule`, `Fiche : ${rec}.`);
  };
  same("vin", "VIN", "danger");
  same("plate", "Immatriculation", "danger");
  same("first_registration", "Date de 1re mise en circulation", "warning");

  // Le titulaire de la carte grise doit être la personne qui présente sa pièce d'identité (ou le tiers enregistré).
  const ids = docs.filter((d) => isId(d.kind) && d.holder_name);
  const cg = docs.filter((d) => /carte grise|immatriculation/i.test(d.kind) && d.holder_name);
  for (const c of cg)
    for (const i of ids)
      if (!namesMatch(c.holder_name, i.holder_name))
        add(
          "danger",
          "Le titulaire de la carte grise n'est pas la personne identifiée",
          `Carte grise : ${c.holder_name} · ${i.kind} : ${i.holder_name}. Exigez un mandat ou la présence du titulaire.`,
        );
  if (ctx.party?.name)
    for (const i of ids)
      if (!namesMatch(ctx.party.name, i.holder_name))
        add(
          "warning",
          "Pièce d'identité au nom d'une autre personne que le tiers",
          `Tiers : ${String(ctx.party.name)} · pièce : ${i.holder_name}.`,
        );

  // Compteur : un kilométrage inférieur à celui du dernier contrôle technique est un signe de compteur trafiqué.
  const ctKm = docs
    .filter((d) => /contrôle technique/i.test(d.kind) && n(d.mileage) > 0)
    .map((d) => n(d.mileage));
  const declared = n(ctx.vehicle?.mileage);
  if (declared > 0 && ctKm.some((k) => k > declared))
    add(
      "danger",
      "Kilométrage inférieur à celui du contrôle technique",
      `Fiche : ${declared} km · contrôle technique : ${Math.max(...ctKm)} km. Vérifiez l'historique sur HistoVec.`,
    );

  if (!docs.some((d) => /situation administrative|non-gage/i.test(d.kind)) && cg.length)
    add(
      "info",
      "Certificat de non-gage absent",
      "Demandez le certificat de situation administrative (gage, opposition, vol) avant tout paiement.",
    );
  return out;
}

const n = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v) || 0);

/** Score de risque de 0 à 100 et niveau affiché. */
export function riskOf(findings: Finding[]): { score: number; risk: "Faible" | "Moyen" | "Élevé" } {
  const score = Math.min(
    100,
    findings.reduce((t, f) => t + (f.level === "danger" ? 35 : f.level === "warning" ? 12 : 3), 0),
  );
  return { score, risk: score >= 50 ? "Élevé" : score >= 20 ? "Moyen" : "Faible" };
}

/** Vérifications officielles à faire soi-même, rappelées à chaque contrôle. */
export const OFFICIAL_CHECKS = [
  {
    label: "Certificat de situation administrative (non-gage) et historique : HistoVec",
    url: "https://histovec.interieur.gouv.fr/",
  },
  {
    label: "Certificat de situation administrative si HistoVec ne répond pas",
    url: "https://siv.interieur.gouv.fr/map-usg-ui/do/accueil_certificat",
  },
] as const;
