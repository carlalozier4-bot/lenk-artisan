/** Envoi d'email via Resend (https://resend.com). Variables Netlify : RESEND_API_KEY, EMAIL_FROM. */
export async function sendEmail(input: { to: string; subject: string; text: string; html?: string; replyTo?: string | undefined; fromName?: string | undefined; attachments?: { filename: string; content: string }[] | undefined }) {
  const key = process.env['RESEND_API_KEY'], from = process.env['EMAIL_FROM'];
  if (!key || !from) throw new Error('Envoi d’email non configuré (RESEND_API_KEY et EMAIL_FROM manquants)');
  const sender = input.fromName ? `${input.fromName.replace(/[<>"]/g, '')} <${from.replace(/^.*<|>$/g, '')}>` : from;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: sender, to: [input.to], subject: input.subject, text: input.text, html: input.html ?? input.text.replace(/\n/g, '<br>'), ...(input.replyTo ? { reply_to: input.replyTo } : {}), ...(input.attachments?.length ? { attachments: input.attachments } : {}) }),
  });
  if (!res.ok) throw new Error(`Email refusé par le service d’envoi (${res.status})`);
}
export const siteOrigin = (request?: string) => (process.env['SITE_URL'] || process.env['URL'] || request || '').replace(/\/+$/, '');
