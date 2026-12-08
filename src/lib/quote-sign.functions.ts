import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader, getRequestIP, getRequestUrl, setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { SIGN_LINK_VALID_DAYS, hashCode, newCode, newSignToken, quoteDigest, sha256Hex, signTokenSchema } from './quote-sign';

type Row = Record<string, unknown>;
const eurTxt = (n: unknown) => `${Number(n ?? 0).toFixed(2).replace('.', ',')} €`;
async function admin() { const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); return supabaseAdmin as unknown as import('@supabase/supabase-js').SupabaseClient; }
async function mailer() { return import('./email.server'); }
const origin = () => { try { return getRequestUrl().origin; } catch { return ''; } };

/** Prépare le lien de signature d'un devis/avenant, passe le devis en « Envoyé » et, pour l'email, l'envoie. */
export const sendQuoteForSignature = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((v: unknown) => z.object({ companyId: z.string().uuid(), quoteId: z.string().uuid(), channel: z.enum(['email', 'whatsapp', 'sms']), reminder: z.boolean().default(false) }).parse(v)).handler(async ({ data, context }) => {
  const u = context.supabase as unknown as import('@supabase/supabase-js').SupabaseClient;
  const q = await context.supabase.from('quotes').select('*').eq('company_id', data.companyId).eq('id', data.quoteId).single();
  if (q.error) throw new Error('Devis introuvable');
  const quote = q.data as unknown as Row;
  if (!['Devis', 'Avenant'].includes(String(quote['kind']))) throw new Error('Seuls les devis et avenants s’envoient à la signature');
  if (!['Brouillon', 'Envoyé'].includes(String(quote['status']))) throw new Error('Ce devis est déjà signé ou refusé');
  if (!Array.isArray(quote['lines']) || quote['lines'].length === 0 || Number(quote['total_ht'] ?? 0) <= 0) throw new Error('Le devis est vide : ajoutez des lignes avant l’envoi');
  const [client, company] = await Promise.all([
    context.supabase.from('clients').select('*').eq('company_id', data.companyId).eq('id', String(quote['client_id'])).single(),
    context.supabase.from('companies').select('*').eq('id', data.companyId).single(),
  ]);
  if (client.error || company.error) throw new Error('Client ou entreprise introuvable');
  const c = client.data as unknown as Row, co = company.data as unknown as Row;
  if (data.channel === 'email' && !String(c['email'] ?? '').trim()) throw new Error('Ce client n’a pas d’adresse email : ajoutez-la sur sa fiche ou choisissez WhatsApp/SMS');
  const token = newSignToken(), now = new Date();
  const wasSent = quote['status'] === 'Envoyé';
  const patch: Row = { status: 'Envoyé', sign_token_hash: await sha256Hex(token), sign_token_expires: new Date(now.getTime() + SIGN_LINK_VALID_DAYS * 86400000).toISOString() };
  if (data.reminder) { patch['reminder_sent_at'] = now.toISOString(); patch['reminder_count'] = Number(quote['reminder_count'] ?? 0) + 1; }
  else { patch['sent_at'] = now.toISOString(); patch['sent_channel'] = data.channel; patch['reminder_sent_at'] = null; patch['reminder_count'] = 0; }
  const channel = data.reminder ? String(quote['sent_channel'] ?? data.channel) : data.channel;
  const up = await u.from('quotes').update(patch).eq('company_id', data.companyId).eq('id', data.quoteId).in('status', ['Brouillon', 'Envoyé']).select('id,number').single();
  if (up.error) throw new Error('Envoi impossible : ' + up.error.message);
  const base = (await mailer()).siteOrigin(origin());
  const link = `${base}/signer#${token}`;
  const number = String((up.data as Row)['number'] ?? '');
  const greeting = `Bonjour ${String(c['first_name'] ?? '')} ${String(c['name'] ?? '')}`.replace(/\s+/g, ' ').trim();
  const body = `${greeting},\n\n${data.reminder ? 'Nous revenons vers vous au sujet de' : 'Voici'} notre devis ${number} « ${String(quote['name'])} » d’un montant de ${eurTxt(quote['total_ht'])} HT.\n\nVous pouvez le consulter et le signer en ligne (signature électronique avec code de vérification) :\n${link}\n\nCe lien est valable ${SIGN_LINK_VALID_DAYS} jours.\n\n${String(co['name'])}\n${String(co['phone'] ?? '')}`;
  let emailed = false;
  if (channel === 'email' && String(c['email'] ?? '').trim()) {
    try {
      await (await mailer()).sendEmail({ to: String(c['email']), subject: `${data.reminder ? 'Rappel · ' : ''}Devis ${number} — ${String(co['name'])}`, text: body, replyTo: String(co['email'] ?? '') || undefined, fromName: String(co['name']) });
      emailed = true;
    } catch (e) {
      await (await admin()).from('quote_events').insert({ company_id: data.companyId, quote_id: data.quoteId, event: 'envoi_echec', detail: { channel, message: e instanceof Error ? e.message : 'erreur' } });
      return { link, channel, emailed: false, number, message: body, error: e instanceof Error ? e.message : 'Envoi email impossible', wasSent };
    }
  }
  await (await admin()).from('quote_events').insert({ company_id: data.companyId, quote_id: data.quoteId, event: data.reminder ? 'relance' : 'envoi', detail: { channel, emailed } });
  return { link, channel, emailed, number, message: body, error: null, wasSent };
});

async function loadByToken(token: string) {
  const db = await admin();
  const q = await db.from('quotes').select('*').eq('sign_token_hash', await sha256Hex(token)).maybeSingle();
  if (q.error || !q.data) throw new Error('Lien de signature invalide ou remplacé par un envoi plus récent');
  const quote = q.data as Row;
  const expires = quote['sign_token_expires'] ? new Date(String(quote['sign_token_expires'])).getTime() : 0;
  if (quote['status'] !== 'Signé' && expires < Date.now()) throw new Error('Ce lien a expiré : demandez-en un nouveau à l’entreprise');
  if (quote['status'] === 'Refusé') throw new Error('Ce devis n’est plus disponible');
  const [client, company] = await Promise.all([db.from('clients').select('*').eq('id', String(quote['client_id'])).single(), db.from('companies').select('*').eq('id', String(quote['company_id'])).single()]);
  if (client.error || company.error) throw new Error('Devis incomplet');
  return { db, quote, client: client.data as Row, company: company.data as Row };
}

export const readQuoteToSign = createServerFn({ method: 'POST' }).inputValidator((v: unknown) => z.object({ token: signTokenSchema }).parse(v)).handler(async ({ data }) => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { db, quote, client, company } = await loadByToken(data.token);
  if (quote['status'] !== 'Signé') await db.from('quote_events').insert({ company_id: quote['company_id'], quote_id: quote['id'], event: 'consultation', detail: { ip: getRequestIP({ xForwardedFor: true }) ?? null } });
  const proof = (quote['signature_proof'] ?? null) as Row | null;
  return {
    company: { name: String(company['name']), email: String(company['email'] ?? ''), phone: String(company['phone'] ?? ''), siret: String(company['siret'] ?? '') },
    client: { name: `${String(client['first_name'] ?? '')} ${String(client['name'])}`.trim(), hasEmail: !!String(client['email'] ?? '').trim() },
    quote: { number: String(quote['number']), name: String(quote['name']), kind: String(quote['kind']), totalHT: Number(quote['total_ht'] ?? 0), notes: String(quote['notes'] ?? ''), lines: (Array.isArray(quote['lines']) ? quote['lines'] : []).map(l => { const v = l as Row; return { name: String(v['name'] ?? ''), quantity: Number(v['quantity'] ?? 0), unitPrice: Number(v['unitPrice'] ?? 0), vatRate: Number(v['vatRate'] ?? 0) }; }) },
    franchise: String(company['tva_regime'] ?? '') === 'franchise',
    signed: quote['status'] === 'Signé' ? { at: String(quote['signed_at'] ?? ''), name: String(proof?.['signerName'] ?? ''), hash: String(proof?.['documentSha256'] ?? '') } : null,
  };
});

export const requestSignatureCode = createServerFn({ method: 'POST' }).inputValidator((v: unknown) => z.object({ token: signTokenSchema }).parse(v)).handler(async ({ data }) => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { db, quote, client, company } = await loadByToken(data.token);
  if (quote['status'] === 'Signé') throw new Error('Ce devis est déjà signé');
  const email = String(client['email'] ?? '').trim();
  if (!email) throw new Error('Aucune adresse email pour recevoir le code : contactez l’entreprise');
  const last = await db.from('quote_signature_codes').select('created_at').eq('quote_id', quote['id']).order('created_at', { ascending: false }).limit(1);
  const lastAt = last.data?.[0] ? new Date(String((last.data[0] as Row)['created_at'])).getTime() : 0;
  if (Date.now() - lastAt < 60000) throw new Error('Un code vient d’être envoyé : patientez une minute avant d’en redemander un');
  const code = newCode();
  const ins = await db.from('quote_signature_codes').insert({ company_id: quote['company_id'], quote_id: quote['id'], code_hash: await hashCode(String(quote['id']), code), expires_at: new Date(Date.now() + 10 * 60000).toISOString() });
  if (ins.error) throw new Error('Code non créé');
  await (await mailer()).sendEmail({ to: email, subject: `Votre code de signature : ${code}`, text: `Votre code de vérification pour signer le devis ${String(quote['number'])} de ${String(company['name'])} : ${code}\n\nIl est valable 10 minutes. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.`, fromName: String(company['name']) });
  await db.from('quote_events').insert({ company_id: quote['company_id'], quote_id: quote['id'], event: 'code_envoye', detail: { to: email.replace(/^(.).*(@.*)$/, '$1***$2') } });
  return { sentTo: email.replace(/^(.{1,2}).*(@.*)$/, '$1***$2') };
});

export const confirmQuoteSignature = createServerFn({ method: 'POST' }).inputValidator((v: unknown) => z.object({ token: signTokenSchema, code: z.string().regex(/^\d{6}$/, 'Code à 6 chiffres'), signerName: z.string().trim().min(2).max(120), accepted: z.literal(true) }).parse(v)).handler(async ({ data }) => {
  setResponseHeader('Cache-Control', 'private, no-store');
  const { db, quote, client, company } = await loadByToken(data.token);
  if (quote['status'] === 'Signé') throw new Error('Ce devis est déjà signé');
  const codes = await db.from('quote_signature_codes').select('*').eq('quote_id', quote['id']).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1);
  const row = codes.data?.[0] as Row | undefined;
  if (!row) throw new Error('Aucun code valide : demandez un nouveau code');
  if (Number(row['attempts']) >= 5) throw new Error('Trop d’essais : demandez un nouveau code');
  await db.from('quote_signature_codes').update({ attempts: Number(row['attempts']) + 1 }).eq('id', row['id']);
  if (row['code_hash'] !== await hashCode(String(quote['id']), data.code)) throw new Error('Code incorrect');
  const ip = getRequestIP({ xForwardedFor: true }) ?? null, ua = getRequestHeader('user-agent') ?? null, at = new Date().toISOString();
  const documentSha256 = await quoteDigest(quote as never);
  const proof = { method: 'Signature électronique simple avec code à usage unique envoyé par email', signerName: data.signerName, signerEmail: String(client['email'] ?? ''), signedAt: at, ip, userAgent: ua, documentSha256, quoteNumber: String(quote['number']), totalHT: Number(quote['total_ht'] ?? 0), mention: 'Bon pour accord' };
  const up = await db.from('quotes').update({ status: 'Signé', signed_at: at, signature_proof: proof }).eq('id', quote['id']).eq('status', 'Envoyé').select('id').maybeSingle();
  if (up.error || !up.data) throw new Error('Signature non enregistrée : ce devis a changé, rechargez la page');
  await db.from('quote_signature_codes').delete().eq('quote_id', quote['id']);
  await db.from('quote_events').insert({ company_id: quote['company_id'], quote_id: quote['id'], event: 'signature', detail: { ip, documentSha256 } });
  const mail = await mailer();
  const txt = `Devis ${String(quote['number'])} « ${String(quote['name'])} » signé électroniquement par ${data.signerName} le ${new Date(at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}.\nEmpreinte du document (SHA-256) : ${documentSha256}`;
  await Promise.allSettled([
    String(client['email'] ?? '') ? mail.sendEmail({ to: String(client['email']), subject: `Confirmation de signature · devis ${String(quote['number'])}`, text: `Bonjour,\n\nNous confirmons la signature du ${txt}\n\nMerci de votre confiance.\n${String(company['name'])}`, fromName: String(company['name']) }) : Promise.resolve(),
    String(company['email'] ?? '') ? mail.sendEmail({ to: String(company['email']), subject: `Devis signé · ${String(quote['number'])} (${data.signerName})`, text: `Bonne nouvelle : le ${txt}\n\nLe chantier est ajouté à votre planning (dates à préciser).` }) : Promise.resolve(),
  ]);
  return { signedAt: at, documentSha256 };
});
