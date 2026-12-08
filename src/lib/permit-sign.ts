/**
 * Contrôle du panneau d'affichage d'une autorisation d'urbanisme (permis, déclaration préalable).
 * Source : service-public.gouv.fr (fiche F1988, vérifiée le 25/02/2026) — articles A424-15 à A424-19 du Code de l'urbanisme :
 * panneau rectangulaire d'au moins 80 cm dans chaque sens, mentions lisibles depuis la voie publique.
 * Cette règle est à confirmer sur le site officiel avant impression (dimensions de référence modifiées par arrêté en 2023).
 */
export const MIN_PANEL_SIDE_CM = 80;
export const PANEL_SOURCE_URL = 'https://www.service-public.gouv.fr/particuliers/vosdroits/f1988';

export type PanelFormat = { key: string; label: string; widthCm: number; heightCm: number };
export const PANEL_FORMATS: PanelFormat[] = [
  { key: 'a4', label: 'A4 (21 × 29,7 cm) — document de travail', widthCm: 21, heightCm: 29.7 },
  { key: 'a3', label: 'A3 (29,7 × 42 cm) — document de travail', widthCm: 29.7, heightCm: 42 },
  { key: 'a0', label: 'A0 (84,1 × 118,9 cm) — panneau d’affichage', widthCm: 84.1, heightCm: 118.9 },
  { key: 'custom', label: 'Dimensions personnalisées', widthCm: 80, heightCm: 120 },
];

export function checkPanelSize(widthCm: number, heightCm: number) {
  const valid = Number.isFinite(widthCm) && Number.isFinite(heightCm) && widthCm > 0 && heightCm > 0;
  if (!valid) return { ok: false, message: 'Dimensions invalides.' };
  const ok = widthCm >= MIN_PANEL_SIDE_CM && heightCm >= MIN_PANEL_SIDE_CM;
  return { ok, message: ok ? `${widthCm} × ${heightCm} cm : respecte le minimum de ${MIN_PANEL_SIDE_CM} cm dans chaque sens.` : `${widthCm} × ${heightCm} cm : trop petit pour l’affichage du permis (minimum ${MIN_PANEL_SIDE_CM} cm dans chaque sens).` };
}

/** Lit « Clé : valeur ; … » dans les notes du chantier. */
export function parseNotes(notes: string) {
  const kv: Record<string, string> = {};
  for (const ln of notes.split(/\r?\n|;/).map(x => x.trim()).filter(Boolean)) { const m = ln.match(/^([^:]{2,40}):\s*(.+)$/); if (m) kv[m[1]!.trim().toLowerCase()] = m[2]!.trim(); }
  return kv;
}
export const pickNote = (kv: Record<string, string>, ...keys: string[]) => { for (const k of keys) for (const [key, v] of Object.entries(kv)) if (key.startsWith(k)) return v; return ''; };

/** Mentions obligatoires (construction nouvelle) qu'on ne trouve pas dans la fiche chantier. */
export function missingMentions(project: { name?: unknown; notes?: unknown }, beneficiary: string) {
  const kv = parseNotes(String(project.notes ?? ''));
  const checks: [string, boolean][] = [
    ['Bénéficiaire (nom ou raison sociale)', beneficiary.trim() !== ''],
    ['Numéro du permis', pickNote(kv, 'permis', 'déclaration', 'declaration', 'autorisation') !== ''],
    ['Date du permis (ex. « Date du permis : 12/10/2026 »)', pickNote(kv, 'date') !== ''],
    ['Nature du projet', String(project.name ?? '').trim() !== ''],
    ['Superficie du terrain (ex. « Terrain : 450 m² »)', pickNote(kv, 'terrain', 'superficie') !== ''],
    ['Surface de plancher autorisée (ex. « Surface : 25 m² »)', pickNote(kv, 'surface') !== ''],
    ['Hauteur de la construction (ex. « Hauteur : 6 m »)', pickNote(kv, 'hauteur') !== ''],
    ['Adresse de la mairie (ex. « Mairie : 1 place de la Mairie, 69000 Lyon »)', pickNote(kv, 'mairie') !== ''],
  ];
  return checks.filter(([, ok]) => !ok).map(([label]) => label);
}
