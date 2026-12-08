import type { Company, BusinessRow } from "@/types/btp";
import { documentTotals } from './operations';

export function companyDocumentContent(company: Company, row: BusinessRow, label: string, client?: BusinessRow) {
  if (row.company_id !== company.id) throw new Error("Ce document appartient à une autre entreprise");
  if (client && (client.company_id !== company.id || client.id !== row['client_id'])) throw new Error('Destinataire d’une autre entreprise ou non rattaché');
  const issuedMention = String(row['tax_mention'] ?? '').trim();
  // Une facture déjà émise garde son régime d'origine ; sinon on suit le régime actuel de l'entreprise.
  const franchise = issuedMention ? /293 ?B/i.test(issuedMention) : company.tva_regime === 'franchise';
  const header = [company.name, `SIRET : ${company.siret}`, company.address,
    `Contact : ${company.email} ${company.phone}`];
  if (!franchise && company.tva_number) header.push(`TVA intracommunautaire : ${company.tva_number}`);
  const part = (label: string, v: unknown) => String(v ?? '').trim() ? `${label} ${String(v).trim()}` : '';
  const join = (...a: string[]) => a.filter(Boolean).join(' | ');
  const footer = [join(company.name, part('SIRET', company.siret)),
    join(part('Assurance décennale :', company.decennale_insurer), part('Police n°', company.decennale_policy)),
    join(part('RC Pro : police n°', company.rc_pro_policy), part('Qualibat n°', company.qualibat_number)),
    join(part('Banque :', company.bank_name), part('IBAN :', company.iban), part('BIC :', company.bic))].filter(Boolean);
  const body = [`${label} : ${String(row['number'] ?? row.name)}`, row.name];
  if (label === "Courrier LRAR") {
    body.push(row.notes ?? "", "Projet de courrier — envoi recommandé non effectué");
  } else if (label === "Panneau de chantier") {
    body.push(`Chantier : ${String(row['code'] ?? row.name)}`, `Adresse : ${String(row['address'] ?? '')}`, row.notes ?? "");
  } else {
    if (client) body.push(`Destinataire : ${client.name} ${String(client['first_name'] ?? '')}`, String(client['address'] ?? ''), String(client['city'] ?? ''), `SIRET client : ${String(client['siret'] ?? '')}`);
    const raw = row['lines'];
    if (Array.isArray(raw) && raw.length) {
      const lines = raw.map(l => { const v = typeof l === 'object' && l !== null && !Array.isArray(l) ? l : {}; return { name: String(v['name'] ?? ''), quantity: Number(v['quantity'] ?? 0), unitPrice: Number(v['unitPrice'] ?? 0), progress: Number(v['progress'] ?? 100), previousProgress: Number(v['previousProgress'] ?? 0), previousBilledHT: typeof v['previousBilledHT'] === 'number' ? v['previousBilledHT'] : undefined, vatRate: franchise ? 0 : Number(v['vatRate'] ?? 0) }; });
      for (const l of lines) body.push(`${l.name} | ${l.quantity} x ${l.unitPrice.toFixed(2)} EUR HT | TVA ${l.vatRate} %`, `Avancement ${l.progress} % | precedent ${l.previousProgress} %`);
      if (label === 'Avoir' || lines.some(l => l.unitPrice < 0)) { body.push(`Montant HT : ${Number(row.total_ht ?? 0).toFixed(2)} EUR`); } else {
      const totals = documentTotals(lines, label === 'Facture' ? Number(row['retention_rate'] ?? company.retention_rate ?? 0) : 0, label === 'Facture' ? Number(row['prorata_rate'] ?? 0) : 0, label === 'Facture' ? Number(row['advance_ht'] ?? 0) : 0);
      body.push(`HT periode : ${totals.monthHT.toFixed(2)} EUR`, ...(franchise ? [] : [`TVA : ${totals.totalVAT.toFixed(2)} EUR | TTC brut : ${totals.grossTTC.toFixed(2)} EUR`]), `Retenue TTC : ${totals.retentionTTC.toFixed(2)} EUR | Prorata TTC : ${totals.prorataTTC.toFixed(2)} EUR`, `Net a regler TTC : ${totals.payableTTC.toFixed(2)} EUR`);
      if (!franchise) for (const vat of totals.vat) body.push(`TVA ${vat.rate} % | Base HT ${vat.base.toFixed(2)} EUR | Taxe ${vat.amount.toFixed(2)} EUR`);
      }
    }
    if(label==="Facture"){ const pro=client?.['client_type']==='professionnel'; body.push(`Pénalités de retard : taux annuel ${Number(row['issue_date'] ? row['late_payment_rate'] ?? 0 : company.late_payment_rate ?? 0) || 10} % à compter du lendemain de l’échéance.`, ...(pro?[`Indemnité forfaitaire pour frais de recouvrement : ${Number(company.recovery_indemnity ?? 40)} EUR (article L441-10 du Code de commerce).`]:[]), `Pas d’escompte pour paiement anticipé.`, `Délai de règlement : ${Number(company.payment_delay_days ?? 30)} jours.`); }
    if(label==="Facture")body.push(`Engagement EJ : ${String(row['order_reference']??'')}`,`Code service Chorus Pro : ${String(row['chorus_service']??'')}`,`Mention TVA : ${issuedMention || (franchise ? company.franchise_mention : '')}`,`Échéance : ${String(row['due_date']??'')}`);
    if (label === 'Devis' && franchise && company.franchise_mention) body.push(company.franchise_mention);
    body.push(`Montant HT : ${Number(row.total_ht ?? row.amount_ht ?? 0).toFixed(2)} EUR`, row.notes ?? "",
      "Document de travail — non validé Factur-X / PDF-A-3", "Transmission plateforme agréée : non effectuée");
  }
  return { header, body, footer };
}