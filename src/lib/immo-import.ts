import type { Field, Row } from "./immo";

const norm = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Lit un CSV (séparateur ; , ou tabulation, guillemets, BOM) et renvoie les lignes de cellules. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].reduce((a, b) =>
    first.split(b).length > first.split(a).length ? b : a,
  );
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export type ImportLine = { n: number; values: Record<string, unknown>; errors: string[] };

function convert(f: Field, raw: string, refs: Row[]): { v?: unknown; err?: string } {
  const t = raw.trim();
  if (!t) return {};
  switch (f.kind) {
    case "number":
    case "money":
    case "percent": {
      const n = Number(t.replace(/[€%\s\u00a0]/g, "").replace(",", "."));
      return Number.isFinite(n) ? { v: n } : { err: `${f.label} : nombre invalide (« ${t} »)` };
    }
    case "date": {
      const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
      const iso = m
        ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`
        : t.slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(Date.parse(iso))
        ? { v: iso }
        : { err: `${f.label} : date invalide (« ${t} », format JJ/MM/AAAA)` };
    }
    case "bool":
      return { v: ["oui", "o", "1", "true", "vrai", "x"].includes(norm(t)) };
    case "select": {
      const o = f.options?.find((x) => norm(x) === norm(t));
      return o ? { v: o } : { err: `${f.label} : « ${t} » inconnu (${f.options?.join(", ")})` };
    }
    case "ref": {
      const r = refs.find(
        (x) => norm((x as Record<string, unknown>)[f.ref?.label ?? "id"]) === norm(t),
      );
      return r ? { v: r.id } : { err: `${f.label} : « ${t} » introuvable dans l'application` };
    }
    default:
      return { v: t };
  }
}

/** Associe les colonnes du fichier aux champs (par libellé ou clé) puis convertit et contrôle chaque ligne. */
export function mapImport(
  rows: string[][],
  fields: Field[],
  refsByTable: Partial<Record<string, Row[]>>,
): { headers: Field[]; unknown: string[]; lines: ImportLine[] } {
  const [head = [], ...body] = rows;
  const byName = new Map<string, Field>();
  for (const f of fields) {
    byName.set(norm(f.label), f);
    byName.set(norm(f.key), f);
  }
  const cols = head.map((h) => byName.get(norm(h)));
  const unknown = head.filter((_, i) => !cols[i]);
  const lines = body.map((cells, i) => {
    const values: Record<string, unknown> = {};
    const errors: string[] = [];
    cols.forEach((f, ci) => {
      if (!f) return;
      const r = convert(f, cells[ci] ?? "", f.ref ? (refsByTable[f.ref.table] ?? []) : []);
      if (r.err) errors.push(r.err);
      else if (r.v !== undefined) values[f.key] = r.v;
    });
    for (const f of fields)
      if (f.required && values[f.key] === undefined && !errors.some((e) => e.startsWith(f.label)))
        errors.push(`${f.label} : obligatoire`);
    return { n: i + 2, values, errors };
  });
  return { headers: cols.filter((f): f is Field => !!f), unknown, lines };
}

/** Modèle CSV (séparateur « ; », lisible par Excel) avec les libellés exacts des colonnes. */
export const csvTemplate = (fields: Field[]) =>
  `\uFEFF${fields
    .filter((f) => !f.createOnly || f.required)
    .map((f) => f.label)
    .join(";")}\n`;
