import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarCheck, CircleAlert, ExternalLink, KeyRound, Lock, Phone, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getGuestStay, saveGuestProfile } from "@/lib/hotel-payments.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { pageHead } from "@/lib/page-head";
import { eur, fdate } from "@/lib/fmt";

export const Route = createFileRoute("/sejour")({
  validateSearch: (s: Record<string, unknown>) => ({ t: typeof s["t"] === "string" ? s["t"] : "" }),
  head: () => ({ ...pageHead("Mon séjour", "Votre réservation, votre paiement et vos informations d'arrivée."), meta: [...pageHead("Mon séjour", "Votre réservation, votre paiement et vos informations d'arrivée.").meta, { name: "robots", content: "noindex, nofollow" }, { name: "referrer", content: "no-referrer" }] }),
  component: Sejour,
});

const TOKEN = /^[0-9a-f]{48}$/;

function Sejour() {
  const { t } = Route.useSearch(), get = useServerFn(getGuestStay);
  const q = useQuery({ queryKey: ["guest-stay", t], queryFn: () => get({ data: { token: t } }), enabled: TOKEN.test(t), retry: false });
  const d = q.data;
  return (
    <div className="public-site min-h-screen p-4 sm:p-8">
      <main className="mx-auto max-w-xl space-y-5">
        {!TOKEN.test(t) && <Box title="Lien incomplet">Ce lien n'est pas valide. Utilisez le lien exact reçu de votre hébergeur.</Box>}
        {TOKEN.test(t) && q.isPending && <p role="status">Chargement de votre séjour…</p>}
        {q.error && <Box title="Page indisponible">Votre séjour n'a pas pu être chargé. Réessayez dans un instant.</Box>}
        {d && !d.found && <Box title="Séjour introuvable">Ce lien ne correspond à aucune réservation. Vérifiez le lien reçu ou contactez votre hébergeur.</Box>}
        {d?.found && d.cancelled && <Box title={d.establishment}>Cette réservation est annulée.{d.contact.phone || d.contact.email ? ` Pour toute question : ${[d.contact.phone, d.contact.email].filter(Boolean).join(" · ")}.` : ""}</Box>}
        {d?.found && !d.cancelled && (
          <>
            <header><div className="text-xs font-semibold uppercase tracking-widest text-primary">{d.establishment}</div><h1 className="mt-1 text-2xl font-semibold">Bonjour {d.guest}</h1><p className="text-sm text-muted-foreground">Réservation {d.ref}</p></header>
            {d.payNow > 0 && (
              <section className={`rounded-lg border p-4 ${d.overdue ? "border-destructive/50 bg-destructive/5" : "bg-card"}`} aria-label="Paiement à régler">
                <div className="flex items-start gap-3">{d.access === "bloque" ? <Lock className="mt-1 h-5 w-5 shrink-0 text-destructive" /> : <CircleAlert className="mt-1 h-5 w-5 shrink-0 text-warning" />}
                  <div>
                    <h2 className="font-semibold">{d.access === "bloque" ? "Votre séjour est en attente de paiement" : "Solde à régler"}</h2>
                    <p className="mt-1 text-sm">Montant à régler : <strong>{eur(d.payNow)}</strong>{d.dueOn ? <> · avant le <strong>{fdate(d.dueOn)}</strong></> : null}</p>
                    {d.access === "bloque" && <p className="mt-2 text-sm text-muted-foreground">Les détails de votre séjour et les informations d'arrivée s'afficheront ici dès réception du paiement.</p>}
                    {d.instructions && <p className="mt-3 whitespace-pre-line rounded-md bg-muted p-3 text-sm">{d.instructions}</p>}
                    {d.paymentLink && <Button asChild className="mt-3"><a href={d.paymentLink} target="_blank" rel="noopener noreferrer">Payer en ligne<ExternalLink /></a></Button>}
                    {!d.instructions && !d.paymentLink && <p className="mt-3 text-sm">Contactez votre hébergeur pour les moyens de paiement{d.contact.phone || d.contact.email ? ` : ${[d.contact.phone, d.contact.email].filter(Boolean).join(" · ")}` : ""}.</p>}
                    <p className="mt-3 text-xs text-muted-foreground">Une fois le paiement reçu, cette page se met à jour. Si vous avez déjà payé, patientez : votre hébergeur doit l'enregistrer.</p>
                  </div>
                </div>
              </section>
            )}
            {"stay" in d && d.stay && (
              <section className="rounded-lg border bg-card p-4" aria-label="Votre séjour">
                <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck className="h-4 w-4 text-primary" />{d.stay.unit}</h2>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Arrivée</dt><dd>{fdate(d.stay.arrival)}{d.stay.checkin ? ` · dès ${d.stay.checkin}` : ""}</dd>
                  <dt className="text-muted-foreground">Départ</dt><dd>{fdate(d.stay.departure)}{d.stay.checkout ? ` · avant ${d.stay.checkout}` : ""}</dd>
                  <dt className="text-muted-foreground">Durée</dt><dd>{d.stay.nights} nuit{d.stay.nights > 1 ? "s" : ""}</dd>
                  <dt className="text-muted-foreground">Voyageurs</dt><dd>{d.stay.adults} adulte{d.stay.adults > 1 ? "s" : ""}{d.stay.children ? `, ${d.stay.children} enfant${d.stay.children > 1 ? "s" : ""}` : ""}</dd>
                  <dt className="text-muted-foreground">Total</dt><dd>{eur(d.stay.total)}</dd>
                  <dt className="text-muted-foreground">Déjà réglé</dt><dd>{eur(d.stay.paid)}</dd>
                </dl>
              </section>
            )}
            {"arrivalInfo" in d && d.arrivalInfo && (
              <section className="rounded-lg border bg-card p-4" aria-label="Informations d'arrivée">
                <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="h-4 w-4 text-primary" />Informations d'arrivée</h2>
                {d.arrivalInfo.address ? <p className="mt-3 text-sm"><strong>Adresse :</strong> {d.arrivalInfo.address}</p> : null}
                {d.arrivalInfo.instructions ? <p className="mt-2 whitespace-pre-line text-sm">{d.arrivalInfo.instructions}</p> : <p className="mt-2 text-sm text-muted-foreground">Votre hébergeur vous enverra les détails d'accès avant votre arrivée.</p>}
                {d.arrivalInfo.securityDeposit > 0 && <p className="mt-3 text-sm text-muted-foreground">Un dépôt de garantie de {eur(d.arrivalInfo.securityDeposit)} est demandé à l'arrivée.</p>}
                {d.arrivalInfo.houseRules && <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">Règlement intérieur</summary><p className="mt-2 whitespace-pre-line text-muted-foreground">{d.arrivalInfo.houseRules}</p></details>}
              </section>
            )}
            {d.access === "resume" && <p className="rounded-md border bg-muted/50 p-3 text-sm"><Lock className="mr-1 inline h-4 w-4" />L'adresse exacte et les informations d'arrivée s'afficheront ici une fois le séjour entièrement réglé.</p>}
            {"profile" in d && d.profile && <GuestProfile token={t} profile={d.profile} others={"otherStays" in d ? d.otherStays : []} />}
            {(d.contact.phone || d.contact.email) && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Phone className="h-4 w-4" />Une question ? {[d.contact.phone, d.contact.email].filter(Boolean).join(" · ")}</p>}
          </>
        )}
      </main>
    </div>
  );
}
function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border bg-card p-5"><h1 className="text-xl font-semibold">{title}</h1><p className="mt-2 text-sm text-muted-foreground">{children}</p></section>;
}

type Profile = { name: string; email: string; phone: string; city: string; country: string; preferences: string; expectedArrival: string };
function GuestProfile({ token, profile, others }: { token: string; profile: Profile; others: Array<{ arrival: string; departure: string; status: string }> }) {
  const save = useServerFn(saveGuestProfile), qc = useQueryClient(), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMsg(""); const f = new FormData(e.currentTarget), v = (k: string) => String(f.get(k) ?? "");
    try { await save({ data: { token, phone: v("phone"), city: v("city"), country: v("country"), preferences: v("preferences"), expectedArrival: v("arrival") } }); await qc.invalidateQueries({ queryKey: ["guest-stay", token] }); setMsg("Merci, vos informations sont enregistrées."); }
    catch (x) { setMsg(x instanceof Error ? x.message : "Enregistrement impossible"); } finally { setBusy(false); }
  }
  return (
    <section className="rounded-lg border bg-card p-4" aria-label="Mon profil">
      <h2 className="flex items-center gap-2 font-semibold"><UserRound className="h-4 w-4 text-primary" />Mon profil voyageur</h2>
      <p className="mt-1 text-sm text-muted-foreground">{profile.name}{profile.email ? ` · ${profile.email}` : ""}. Aidez votre hébergeur à préparer votre accueil.</p>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="gp-phone">Téléphone</Label><Input id="gp-phone" name="phone" maxLength={40} defaultValue={profile.phone} autoComplete="tel" /></div>
          <div><Label htmlFor="gp-arr">Heure d'arrivée prévue</Label><Input id="gp-arr" name="arrival" maxLength={40} defaultValue={profile.expectedArrival} placeholder="Ex. vers 18 h" /></div>
          <div><Label htmlFor="gp-city">Ville</Label><Input id="gp-city" name="city" maxLength={100} defaultValue={profile.city} /></div>
          <div><Label htmlFor="gp-country">Pays</Label><Input id="gp-country" name="country" maxLength={100} defaultValue={profile.country} /></div>
        </div>
        <div><Label htmlFor="gp-pref">Préférences et demandes (lit bébé, allergies alimentaires, régime…)</Label><textarea id="gp-pref" name="preferences" maxLength={1000} rows={3} defaultValue={profile.preferences} className="w-full rounded-md border bg-background p-2 text-sm" /></div>
        {msg && <p role="status" className="text-sm">{msg}</p>}
        <Button disabled={busy}>Enregistrer mes informations</Button>
      </form>
      {others.length > 0 && <div className="mt-4 text-sm"><h3 className="font-medium">Mes autres séjours ici</h3><ul className="mt-1 space-y-1 text-muted-foreground">{others.map((o) => <li key={o.arrival}>{fdate(o.arrival)} → {fdate(o.departure)} · {o.status}</li>)}</ul></div>}
    </section>
  );
}
