type Row = Record<string, unknown> & { id: string };
export type ClientSearchData = { projects?: Row[]; quotes?: Row[]; invoices?: Row[] };
export type ClientFilters = { type?: string; vip?: boolean; unpaid?: boolean };

/** Minuscules sans accents, espaces normalisés. */
export const norm = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr').replace(/\s+/g, ' ').trim();
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');

/**
 * Recherche de clients : chaque mot saisi doit se retrouver (ET), sans tenir compte des accents ni de la casse.
 * Cherche dans la fiche (nom, prénom, téléphone, email, ville, adresse, SIRET, notes) et dans ses chantiers, devis et factures.
 */
export function searchClients(clients: Row[], data: ClientSearchData, text: string, filters: ClientFilters = {}, unpaidClientIds: Set<string> = new Set()) {
  const phoneMode = /^[\d\s.+-]+$/.test(text.trim()) && digits(text).length >= 3;
  const tokens = phoneMode ? [digits(text)] : norm(text).split(' ').filter(Boolean);
  const byClient = (rows: Row[] | undefined, key = 'client_id') => { const m = new Map<string, Row[]>(); for (const r of rows ?? []) { const id = String(r[key] ?? ''); if (id) m.set(id, [...(m.get(id) ?? []), r]); } return m; };
  const projects = byClient(data.projects), quotes = byClient(data.quotes), invoices = byClient(data.invoices);
  return clients.flatMap(c => {
    if (filters.type && filters.type !== 'tous' && String(c['client_type'] ?? 'particulier') !== filters.type) return [];
    if (filters.vip && !c['vip']) return [];
    if (filters.unpaid && !unpaidClientIds.has(c.id)) return [];
    const own = [c['name'], c['first_name'], `${String(c['first_name'] ?? '')} ${String(c['name'] ?? '')}`, `${String(c['name'] ?? '')} ${String(c['first_name'] ?? '')}`, c['email'], c['city'], c['address'], c['siret'], c['notes'], c['client_type']].map(norm);
    const phone = digits(c['phone']);
    const linked: { label: string; text: string }[] = [
      ...(projects.get(c.id) ?? []).map(p => ({ label: `Chantier : ${String(p['name'])}`, text: norm(`${String(p['name'])} ${String(p['code'] ?? '')} ${String(p['address'] ?? '')}`) })),
      ...(quotes.get(c.id) ?? []).map(q => ({ label: `${String(q['kind'] ?? 'Devis')} ${String(q['number'] ?? '')}`, text: norm(`${String(q['number'] ?? '')} ${String(q['name'])}`) })),
      ...(invoices.get(c.id) ?? []).map(i => ({ label: `Facture ${String(i['number'] ?? '')}`, text: norm(`${String(i['number'] ?? '')} ${String(i['name'])}`) })),
    ];
    const reasons: string[] = [];
    for (const tok of tokens) {
      const tokDigits = digits(tok);
      if (own.some(o => o.includes(tok)) || (tokDigits.length >= 3 && phone.includes(tokDigits))) continue;
      const hit = linked.find(l => l.text.includes(tok));
      if (!hit) return [];
      if (!reasons.includes(hit.label)) reasons.push(hit.label);
    }
    return [{ client: c, reasons }];
  });
}

/** Recherche générique dans des documents ou chantiers : mots en ET, sans accents, sur les champs donnés + nom du client + nom du chantier. */
export function searchRecords(rows: Row[], text: string, extra: (r: Row) => string[], status = 'tous', statusOf: (r: Row) => string = r => String(r['status'] ?? '')) {
  const tokens = norm(text).split(' ').filter(Boolean);
  return rows.filter(r => {
    if (status !== 'tous' && statusOf(r) !== status) return false;
    const hay = norm([r['name'], r['number'], r['code'], r['address'], r['notes'], r['kind'], statusOf(r), ...extra(r)].map(v => String(v ?? '')).join(' '));
    return tokens.every(t => hay.includes(t));
  });
}
