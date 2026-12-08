import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BedDouble, CheckCircle2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getOnlinePage, quoteOnline, requestOnline } from "@/lib/hotel-online.functions";
import { pageHead } from "@/lib/page-head";
import { eur } from "@/lib/fmt";

export const Route = createFileRoute("/reserver")({
  validateSearch: (s: Record<string, unknown>) => ({ e: typeof s["e"] === "string" ? s["e"] : "" }),
  head: () => ({ ...pageHead("Réserver mon séjour", "Choisissez vos dates et réservez en direct."), meta: [...pageHead("Réserver mon séjour", "Choisissez vos dates et réservez en direct.").meta, { name: "robots", content: "noindex" }] }),
  component: Reserver,
});

type Quote = Awaited<ReturnType<typeof quoteOnline>>;
const SLUG = /^[0-9a-f]{12}$/;

function Reserver() {
  const { e } = Route.useSearch(), page = useServerFn(getOnlinePage), quote = useServerFn(quoteOnline), request = useServerFn(requestOnline);
  const q = useQuery({ queryKey: ["online-page", e], queryFn: () => page({ data: { slug: e } }), enabled: SLUG.test(e), retry: false });
  const [unitId, setUnitId] = useState(""), [price, setPrice] = useState<Quote | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [done, setDone] = useState<{ ref: string; url: string } | null>(null);
  const [stay, setStay] = useState({ arrival: "", departure: "", adults: 2, children: 0 });
  const today = new Date().toISOString().slice(0, 10);
  const d = q.data && q.data.available ? q.data : null;
  async function check(ev: FormEvent) {
    ev.preventDefault(); setErr(""); setPrice(null); setBusy(true);
    try { setPrice(await quote({ data: { slug: e, unitId, ...stay } })); } catch (x) { setErr(x instanceof Error ? x.message : "Tarif indisponible"); } finally { setBusy(false); }
  }
  async function send(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault(); setErr(""); setBusy(true); const f = new FormData(ev.currentTarget);
    try { setDone(await request({ data: { slug: e, unitId, ...stay, name: String(f.get("name")), email: String(f.get("email")), phone: String(f.get("phone") ?? ""), message: String(f.get("message") ?? ""), website: String(f.get("website") ?? "") } })); }
    catch (x) { setErr(x instanceof Error ? x.message : "Demande impossible"); } finally { setBusy(false); }
  }
  return (
    <div className="public-site min-h-screen p-4 sm:p-8">
      <main className="mx-auto max-w-2xl space-y-5">
        {!SLUG.test(e) && <Box title="Lien incomplet">Ce lien de réservation n'est pas valide.</Box>}
        {q.isPending && SLUG.test(e) && <p role="status">Chargement…</p>}
        {q.data && !q.data.available && <Box title="Réservation indisponible">La réservation en ligne n'est pas ouverte pour cet établissement. Contactez-le directement.</Box>}
        {d && done && (
          <section className="rounded-lg border bg-card p-5" role="status">
            <h1 className="flex items-center gap-2 text-xl font-semibold"><CheckCircle2 className="h-5 w-5 text-success" />Demande enregistrée</h1>
            <p className="mt-2 text-sm">Vos dates sont bloquées sous la référence <strong>{done.ref}</strong>. Le séjour sera confirmé à réception de l'acompte. Un e-mail récapitulatif vous est envoyé.</p>
            <Button asChild className="mt-4"><a href={done.url}>Régler l'acompte et suivre mon séjour</a></Button>
          </section>
        )}
        {d && !done && (
          <>
            <header><div className="text-xs font-semibold uppercase tracking-widest text-primary">{d.establishment}</div><h1 className="mt-1 text-2xl font-semibold">Réservez en direct</h1>{d.welcome && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{d.welcome}</p>}</header>
            <form onSubmit={check} className="space-y-4 rounded-lg border bg-card p-4">
              <fieldset className="space-y-2"><legend className="font-semibold">1. Choisissez votre hébergement</legend>
                {d.units.map((u) => (
                  <label key={u.id} className={`flex cursor-pointer items-center justify-between gap-3 rounded-md border p-3 ${unitId === u.id ? "border-primary bg-accent/40" : ""}`}>
                    <span className="flex items-center gap-2"><input type="radio" name="unit" value={u.id} checked={unitId === u.id} onChange={() => { setUnitId(u.id); setPrice(null); }} required /><BedDouble className="h-4 w-4 text-primary" /><span><strong>{u.name}</strong><span className="block text-xs text-muted-foreground">{u.kind} · jusqu'à {u.capacity} pers. · séjour min. {u.minNights} nuit{u.minNights > 1 ? "s" : ""}</span></span></span>
                    <span className="text-sm">dès {eur(u.fromPrice)} / nuit</span>
                  </label>
                ))}
              </fieldset>
              <fieldset className="space-y-2"><legend className="font-semibold">2. Vos dates et voyageurs</legend>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="o-arr">Arrivée</Label><Input id="o-arr" type="date" min={today} required value={stay.arrival} onChange={(x) => { setStay({ ...stay, arrival: x.target.value }); setPrice(null); }} /></div>
                  <div><Label htmlFor="o-dep">Départ</Label><Input id="o-dep" type="date" min={stay.arrival || today} required value={stay.departure} onChange={(x) => { setStay({ ...stay, departure: x.target.value }); setPrice(null); }} /></div>
                  <div><Label htmlFor="o-ad">Adultes</Label><Input id="o-ad" type="number" min={1} max={50} required value={stay.adults} onChange={(x) => { setStay({ ...stay, adults: Number(x.target.value) }); setPrice(null); }} /></div>
                  <div><Label htmlFor="o-ch">Enfants</Label><Input id="o-ch" type="number" min={0} max={50} value={stay.children} onChange={(x) => { setStay({ ...stay, children: Number(x.target.value) }); setPrice(null); }} /></div>
                </div>
              </fieldset>
              <Button disabled={busy || !unitId}>Voir le prix de mon séjour</Button>
            </form>
            {err && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{err}</p>}
            {price && (
              <>
                <section className="rounded-lg border bg-card p-4" aria-label="Prix du séjour">
                  <h2 className="font-semibold">Votre prix pour {price.nights} nuit{price.nights > 1 ? "s" : ""}</h2>
                  <dl className="mt-2 grid grid-cols-2 gap-1 text-sm"><dt>Hébergement</dt><dd className="text-right">{eur(price.nightsAmount)}</dd><dt>Ménage de fin de séjour</dt><dd className="text-right">{eur(price.cleaning)}</dd><dt>Taxe de séjour</dt><dd className="text-right">{eur(price.tax)}</dd><dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{eur(price.total)}</dd></dl>
                  <p className="mt-2 text-xs text-muted-foreground">Acompte à régler après votre demande : {eur(price.deposit)}. Le solde est dû avant votre arrivée.</p>
                </section>
                <form onSubmit={send} className="space-y-3 rounded-lg border bg-card p-4">
                  <h2 className="flex items-center gap-2 font-semibold"><Users className="h-4 w-4" />3. Vos coordonnées</h2>
                  <div><Label htmlFor="o-name">Nom et prénom</Label><Input id="o-name" name="name" required minLength={2} maxLength={120} autoComplete="name" /></div>
                  <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="o-mail">E-mail</Label><Input id="o-mail" name="email" type="email" required autoComplete="email" /></div><div><Label htmlFor="o-tel">Téléphone</Label><Input id="o-tel" name="phone" autoComplete="tel" maxLength={40} /></div></div>
                  <div><Label htmlFor="o-msg">Message (facultatif)</Label><Input id="o-msg" name="message" maxLength={1000} /></div>
                  <div aria-hidden className="hidden"><label>Ne pas remplir<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                  <Button disabled={busy}>Envoyer ma demande de réservation</Button>
                  <p className="text-xs text-muted-foreground">Aucun paiement à cette étape. Vos dates sont bloquées, puis confirmées à réception de l'acompte.</p>
                </form>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border bg-card p-5"><h1 className="text-xl font-semibold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{children}</p></section>;
}
