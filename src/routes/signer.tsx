import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { FileSignature, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { readQuoteToSign, requestSignatureCode, confirmQuoteSignature } from '@/lib/quote-sign.functions';
import { signTokenSchema } from '@/lib/quote-sign';
import { pageHead } from '@/lib/page-head';
import { eur } from '@/lib/fmt';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const Route = createFileRoute('/signer')({ head: () => ({ ...pageHead("Signer mon devis", "Consultez et signez électroniquement votre devis.") }), component: SignPage });

type Data = Awaited<ReturnType<typeof readQuoteToSign>>;
function SignPage() {
  const read = useServerFn(readQuoteToSign), request = useServerFn(requestSignatureCode), confirm = useServerFn(confirmQuoteSignature);
  const [token, setToken] = useState(''), [data, setData] = useState<Data>(), [error, setError] = useState(''), [busy, setBusy] = useState(false), [sentTo, setSentTo] = useState(''), [code, setCode] = useState(''), [name, setName] = useState(''), [ok, setOk] = useState(false), [accepted, setAccepted] = useState(false), [done, setDone] = useState<{ signedAt: string; documentSha256: string }>();
  useEffect(() => {
    const value = window.location.hash.slice(1);
    const parsed = signTokenSchema.safeParse(value);
    if (!parsed.success) { setError('Lien de signature invalide.'); return; }
    setToken(value); window.history.replaceState(null, '', window.location.pathname);
    read({ data: { token: value } }).then(d => { setData(d); setName(d.client.name); }).catch(e => setError(e instanceof Error ? e.message : 'Lien invalide'));
  }, [read]);
  const act = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Action impossible'); } finally { setBusy(false); } };
  const franchise = data?.franchise;
  const vat = data ? data.quote.lines.reduce((s, l) => s + l.quantity * l.unitPrice * (franchise ? 0 : l.vatRate) / 100, 0) : 0;
  return <div className="public-site min-h-screen"><div className="mx-auto max-w-3xl space-y-6 px-5 py-10">
    <h1 className="flex items-center gap-2 text-2xl font-bold"><FileSignature className="h-6 w-6"/>Signature de devis</h1>
    {error && <p role="alert" className="rounded-md border border-destructive p-3 text-destructive">{error}</p>}
    {!data && !error && <p role="status">Chargement…</p>}
    {data && <>
      <section className="rounded-lg border p-5">
        <p className="text-sm text-muted-foreground">{data.company.name}{data.company.siret ? ` · SIRET ${data.company.siret}` : ''}</p>
        <h2 className="mt-1 text-xl font-semibold">{data.quote.kind} {data.quote.number} · {data.quote.name}</h2>
        <p className="text-sm text-muted-foreground">Pour {data.client.name}</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full min-w-max text-sm"><thead><tr className="border-b text-left"><th className="py-2">Désignation</th><th>Qté</th><th>PU HT</th><th>TVA</th><th className="text-right">Total HT</th></tr></thead><tbody>{data.quote.lines.map((l, i) => <tr key={i} className="border-b"><td className="py-2 pr-4">{l.name}</td><td>{l.quantity}</td><td>{eur(l.unitPrice)}</td><td>{franchise ? '—' : `${l.vatRate} %`}</td><td className="text-right">{eur(l.quantity * l.unitPrice)}</td></tr>)}</tbody></table></div>
        <div className="mt-4 space-y-1 text-right text-sm"><div>Total HT <strong>{eur(data.quote.totalHT)}</strong></div>{!franchise && <><div>TVA {eur(vat)}</div><div className="text-base">Total TTC <strong>{eur(data.quote.totalHT + vat)}</strong></div></>}{franchise && <div className="text-muted-foreground">TVA non applicable, art. 293 B du CGI</div>}</div>
        {data.quote.notes && <p className="mt-4 text-sm">{data.quote.notes}</p>}
      </section>
      {(data.signed || done) ? <section className="rounded-lg border border-primary p-5" role="status"><p className="flex items-center gap-2 font-semibold text-primary"><CheckCircle2/>Devis signé</p><p className="mt-2 text-sm">Signé le {new Date(done?.signedAt ?? data.signed?.at ?? '').toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}{data.signed?.name ? ` par ${data.signed.name}` : ''}. Une confirmation vous est envoyée par email.</p><p className="mt-2 break-all text-xs text-muted-foreground">Empreinte du document (SHA-256) : {done?.documentSha256 ?? data.signed?.hash}</p></section>
      : <section className="space-y-4 rounded-lg border p-5">
        <p className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5"/>Signer électroniquement</p>
        {!sentTo ? <><p className="text-sm text-muted-foreground">Pour vérifier votre identité, nous vous envoyons un code à 6 chiffres par email.</p><Button disabled={busy || !data.client.hasEmail} onClick={() => act(async () => { const r = await request({ data: { token } }); setSentTo(r.sentTo); })}>{busy ? 'Envoi…' : 'Recevoir mon code par email'}</Button>{!data.client.hasEmail && <p className="text-sm text-destructive">Aucun email enregistré : contactez {data.company.name}{data.company.phone ? ` au ${data.company.phone}` : ''}.</p>}</>
        : <form className="space-y-3" onSubmit={e => { e.preventDefault(); void act(async () => { const r = await confirm({ data: { token, code, signerName: name, accepted: true as const } }); setDone(r); setOk(true); }); }}>
          <p className="text-sm">Code envoyé à {sentTo} (valable 10 minutes).</p>
          <div><Label htmlFor="sig-code">Code reçu</Label><Input id="sig-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required/></div>
          <div><Label htmlFor="sig-name">Nom et prénom du signataire</Label><Input id="sig-name" value={name} onChange={e => setName(e.target.value)} required minLength={2}/></div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={accepted} onChange={e => setAccepted(e.target.checked)}/>Bon pour accord : j’ai lu ce devis et je l’accepte pour {eur(data.quote.totalHT)} HT.</label>
          <div className="flex flex-wrap gap-2"><Button disabled={busy || ok || code.length !== 6 || !accepted || name.trim().length < 2}>{busy ? 'Signature…' : 'Signer le devis'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => act(async () => { const r = await request({ data: { token } }); setSentTo(r.sentTo); })}>Renvoyer un code</Button></div>
        </form>}
        <p className="text-xs text-muted-foreground">Signature électronique simple : nous conservons la date, l’adresse IP, le navigateur et l’empreinte du document comme preuve.</p>
      </section>}
    </>}
  </div></div>;
}
