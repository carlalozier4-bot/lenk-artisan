/**
 * Synthèse de conformité BTP (bloc « Conformité réglementaire » du Tableau de Bord du Sheet).
 * Calculée uniquement à partir de ce que l'artisan a saisi : aucun voyant vert par défaut.
 */
export type ComplianceRow = {
  category?: string | undefined;
  status?: string | undefined;
  due_date?: string | null | undefined;
  entry_date?: string | null | undefined;
};
export type ComplianceLevel = "ok" | "watch" | "bad" | "empty";
export type ComplianceItem = { key: string; label: string; level: ComplianceLevel; value: string; note: string };

const DAY = 86_400_000;
const ts = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** Validité d'un registre daté (habilitations, VGP) : échéance absente = sans limite. */
export function validity(rows: ComplianceRow[], today: string, warnDays = 60) {
  const total = rows.length;
  let expired = 0, soon = 0;
  for (const r of rows) {
    if (!r.due_date) continue;
    const left = Math.floor((ts(r.due_date) - ts(today)) / DAY);
    if (left < 0) expired++;
    else if (left <= warnDays) soon++;
  }
  return { total, valid: total - expired, expired, soon };
}

function dated(label: string, key: string, rows: ComplianceRow[], today: string): ComplianceItem {
  const v = validity(rows, today);
  if (v.total === 0) return { key, label, level: "empty", value: "Aucune saisie", note: "À renseigner dans Sécurité" };
  const level: ComplianceLevel = v.expired > 0 ? "bad" : v.soon > 0 ? "watch" : "ok";
  const note = v.expired > 0 ? `${v.expired} expiré(s)` : v.soon > 0 ? `${v.soon} à renouveler sous 60 jours` : "Tous valides";
  return { key, label, level, value: `${v.valid}/${v.total} valides`, note };
}

/** DUERP : au moins un risque saisi, et mis à jour dans les 12 derniers mois (art. R4121-2 Code du travail). */
function duerp(rows: ComplianceRow[], today: string): ComplianceItem {
  const label = "DUERP (R4121-1)";
  if (rows.length === 0) return { key: "duerp", label, level: "empty", value: "Aucune saisie", note: "Document unique à établir" };
  const last = rows.map((r) => r.entry_date).filter((d): d is string => Boolean(d)).sort().at(-1);
  if (!last) return { key: "duerp", label, level: "watch", value: `${rows.length} risque(s)`, note: "Date de mise à jour inconnue" };
  const age = Math.floor((ts(today) - ts(last)) / DAY);
  return age > 365
    ? { key: "duerp", label, level: "bad", value: `${rows.length} risque(s)`, note: `Dernière mise à jour il y a plus d'un an (${last})` }
    : { key: "duerp", label, level: "ok", value: `${rows.length} risque(s)`, note: `Mis à jour le ${last}` };
}

function waste(rows: ComplianceRow[]): ComplianceItem {
  const label = "Suivi déchets chantier";
  if (rows.length === 0) return { key: "waste", label, level: "empty", value: "Aucun bordereau", note: "Tri 7 flux à tracer" };
  const open = rows.filter((r) => (r.status ?? "") === "À suivre").length;
  return { key: "waste", label, level: open > 0 ? "watch" : "ok", value: `${rows.length} bordereau(x)`, note: open > 0 ? `${open} à suivre` : "Tous traités" };
}

export function complianceSummary(input: { safety: ComplianceRow[]; waste: ComplianceRow[]; today: string }) {
  const by = (c: string) => input.safety.filter((r) => r.category === c);
  const items = [
    dated("Habilitations & CACES", "habilitations", by("Habilitation"), input.today),
    dated("Vérifications VGP engins", "vgp", by("VGP"), input.today),
    duerp(by("Risque DUERP"), input.today),
    waste(input.waste),
  ];
  const worst: ComplianceLevel = items.some((i) => i.level === "bad") ? "bad" : items.some((i) => i.level === "watch") ? "watch" : items.some((i) => i.level === "empty") ? "empty" : "ok";
  return { items, level: worst };
}
