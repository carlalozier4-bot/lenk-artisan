import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Home, LockKeyhole, ArrowRight, FileText, Mail, ShieldCheck, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  acceptTenantInvite,
  claimTenantInvite,
  createTicket,
  getTenantSpace,
  sendAgencyMessage,
  uploadInsurance,
  TICKET_TYPES,
  TICKET_PRIORITIES,
} from "@/lib/immo-tenant.functions";
import { portalTokenSchema } from "@/lib/client-portal";
import { pageHead } from "@/lib/page-head";
import { eur } from "@/lib/fmt";
import { ChangePassword } from "@/components/app/ChangePassword";
import { InstallApp } from "@/components/app/InstallApp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const title = "Espace locataire";
const desc =
  "Accès privé à votre bail, vos quittances, votre assurance et vos demandes d'intervention.";
export const Route = createFileRoute("/espace-locataire")({
  head: () => ({
    ...pageHead(title, desc),
    meta: [...pageHead(title, desc).meta, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: TenantPage,
});

const fr = (d: string | null) =>
  d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR") : "—";
const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");
const KIND: Record<string, string> = {
  bail_signe: "Bail signé",
  bail_modele: "Bail",
  quittance: "Quittance",
  edl_signe: "État des lieux",
  assurance: "Assurance",
};
const toB64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(new Error("Lecture du fichier impossible"));
    r.readAsDataURL(f);
  });
const toFile = async (f: File) => ({
  name: f.name,
  mime: f.type as "image/jpeg",
  data: await toB64(f),
});

function TenantPage() {
  const accept = useServerFn(acceptTenantInvite),
    claimFn = useServerFn(claimTenantInvite),
    load = useServerFn(getTenantSpace);
  const qc = useQueryClient();
  const [invite, setInvite] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false),
    [loginEmail, setLoginEmail] = useState(""),
    [signed, setSigned] = useState(false);
  useEffect(() => {
    const inv = new URLSearchParams(window.location.search).get("invite");
    if (inv && portalTokenSchema.safeParse(inv).success) setInvite(inv);
    void supabase.auth.getSession().then((r) => setSigned(Boolean(r.data.session)));
  }, []);
  const space = useQuery({ queryKey: ["tenant-space"], queryFn: () => load(), enabled: signed });

  async function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setMsg("");
    const r = await supabase.auth.signInWithPassword({
      email: String(f.get("email")).trim(),
      password: String(f.get("password")),
    });
    if (r.error) {
      setBusy(false);
      setMsg("E-mail ou mot de passe incorrect.");
      return;
    }
    if (invite) {
      try {
        await claimFn({ data: { token: invite } });
        setInvite("");
        window.history.replaceState(null, "", window.location.pathname);
      } catch (err) {
        setMsg(errMsg(err));
      }
    }
    setSigned(true);
    await qc.invalidateQueries({ queryKey: ["tenant-space"] });
    setBusy(false);
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      pw = String(f.get("password"));
    if (pw !== String(f.get("again")))
      return setMsg("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    setMsg("");
    try {
      const r = await accept({ data: { token: invite, password: pw } });
      if (r.status === "exists") {
        setLoginEmail(r.email);
        setMsg(
          "Un compte existe déjà avec cette adresse : connectez-vous avec votre mot de passe actuel.",
        );
        return;
      }
      const s = await supabase.auth.signInWithPassword({ email: r.email, password: pw });
      if (s.error)
        throw new Error("Compte créé : connectez-vous avec votre e-mail et votre mot de passe.");
      setInvite("");
      window.history.replaceState(null, "", window.location.pathname);
      setSigned(true);
    } catch (err) {
      setMsg(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    await supabase.auth.signOut();
    setSigned(false);
    qc.removeQueries({ queryKey: ["tenant-space"] });
  }

  return (
    <div className="public-site min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
          <span className="flex items-center gap-2 font-semibold">
            <Home className="text-primary" />
            LENK OS
          </span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <LockKeyhole className="h-4 w-4" />
            Espace locataire privé
            {signed && (
              <button type="button" className="ml-3 underline" onClick={() => void signOut()}>
                Me déconnecter
              </button>
            )}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">
        <InstallApp label="Installer l’espace locataire" />
        {!signed ? (
          <div className="mx-auto max-w-lg py-10">
            <h1 className="text-3xl font-semibold">Votre espace locataire</h1>
            {invite && (
              <form className="mt-8 space-y-4" onSubmit={(e) => void create(e)}>
                <p className="text-sm text-muted-foreground">
                  Créez votre mot de passe. Votre identifiant sera l'adresse e-mail que votre agence
                  a indiquée sur votre bail.
                </p>
                <Label htmlFor="pw">Mot de passe (10 caractères minimum)</Label>
                <Input
                  id="pw"
                  name="password"
                  type="password"
                  minLength={10}
                  autoComplete="new-password"
                  required
                />
                <Label htmlFor="pw2">Confirmez le mot de passe</Label>
                <Input
                  id="pw2"
                  name="again"
                  type="password"
                  minLength={10}
                  autoComplete="new-password"
                  required
                />
                <Button disabled={busy} className="w-full">
                  {busy ? "Création…" : "Créer mon espace"}
                  <ArrowRight />
                </Button>
              </form>
            )}
            {(!invite || loginEmail) && (
              <form className="mt-8 space-y-4" onSubmit={(e) => void login(e)}>
                <h2 className="text-lg font-semibold">Se connecter</h2>
                <Label htmlFor="em">Adresse e-mail</Label>
                <Input
                  id="em"
                  name="email"
                  type="email"
                  autoComplete="username"
                  defaultValue={loginEmail}
                  required
                />
                <Label htmlFor="pw3">Mot de passe</Label>
                <Input
                  id="pw3"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
                <Button disabled={busy} className="w-full">
                  {busy ? "Connexion…" : "Me connecter"}
                  <ArrowRight />
                </Button>
              </form>
            )}
            {msg && (
              <p role="alert" className="mt-4 text-warning">
                {msg}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-4 space-y-10">
            <ChangePassword />
            {space.isPending && <p role="status">Chargement…</p>}
            {space.error && (
              <p role="alert" className="text-warning">
                Espace indisponible : {errMsg(space.error)}
              </p>
            )}
            {space.data?.length === 0 && (
              <p className="text-muted-foreground">
                Aucun logement n'est relié à ce compte. Demandez une invitation à votre agence.
              </p>
            )}
            {space.data?.map((s) => (
              <LeaseSpace key={s.leaseId} s={s} onChange={() => void space.refetch()} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

type Space = Awaited<ReturnType<typeof getTenantSpace>>[number];

function LeaseSpace({ s, onChange }: { s: Space; onChange: () => void }) {
  const send = useServerFn(sendAgencyMessage),
    ticket = useServerFn(createTicket),
    insure = useServerFn(uploadInsurance);
  const [note, setNote] = useState(""),
    [tab, setTab] = useState<"logement" | "documents" | "tickets">("logement");
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setNote("");
    try {
      await fn();
      setNote(ok);
      onChange();
    } catch (e) {
      setNote(errMsg(e));
    }
  };
  const ins = s.lease.insurance_until;
  const insDays = ins
    ? Math.ceil((new Date(`${ins}T12:00:00`).getTime() - Date.now()) / 86_400_000)
    : null;
  const tabBtn = (k: typeof tab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(k)}
      className={`border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`}
    >
      {label}
    </button>
  );

  async function onTicket(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    const photos = (f.getAll("photos") as File[]).filter((x) => x.size > 0),
      docs = (f.getAll("docs") as File[]).filter((x) => x.size > 0);
    await run(async () => {
      await ticket({
        data: {
          leaseId: s.leaseId,
          subject: String(f.get("subject")),
          description: String(f.get("description") ?? ""),
          type: String(f.get("type")) as (typeof TICKET_TYPES)[number],
          priority: String(f.get("priority")) as (typeof TICKET_PRIORITIES)[number],
          availability: String(f.get("availability") ?? ""),
          photos: await Promise.all(photos.map(toFile)),
          docs: await Promise.all(docs.map(toFile)),
        },
      });
      form.reset();
    }, "Ticket envoyé à votre agence.");
  }
  async function onInsurance(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form),
      file = f.get("file") as File;
    if (!file || !file.size) return setNote("Choisissez l'attestation (PDF ou photo).");
    await run(async () => {
      await insure({
        data: { leaseId: s.leaseId, validUntil: String(f.get("until")), file: await toFile(file) },
      });
      form.reset();
    }, "Attestation transmise à votre agence.");
  }
  async function onMessage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    await run(async () => {
      await send({
        data: {
          leaseId: s.leaseId,
          subject: String(f.get("subject")),
          message: String(f.get("message")),
        },
      });
      form.reset();
    }, "Message envoyé à votre agence.");
  }

  return (
    <section className="rounded-lg border border-border p-5">
      <p className="text-sm text-primary">{s.agency.name}</p>
      <h1 className="mt-1 text-2xl font-semibold">{s.property || "Votre logement"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Bail {s.lease.ref} · {s.lease.status}
        {s.agency.phone ? ` · ${s.agency.phone}` : ""}
      </p>
      <div role="tablist" className="mt-4 flex gap-1 border-b">
        {tabBtn("logement", "Mon logement")}
        {tabBtn("documents", "Documents")}
        {tabBtn("tickets", "Tickets d'intervention")}
      </div>
      {note && (
        <p role="status" className="mt-3 rounded bg-muted px-3 py-2 text-sm">
          {note}
        </p>
      )}

      {tab === "logement" && (
        <div className="mt-5 space-y-6">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Info k="Début du bail" v={fr(s.lease.start_on)} />
            <Info
              k="Échéance du bail"
              v={
                s.lease.end_on
                  ? `${fr(s.lease.end_on)}${s.lease.days_left !== null ? ` (${s.lease.days_left >= 0 ? `dans ${s.lease.days_left} jours` : "échu"})` : ""}`
                  : "Reconduction tacite"
              }
            />
            <Info k="Loyer hors charges" v={eur(s.lease.rent_hc)} />
            <Info k="Charges" v={eur(s.lease.charges)} />
            <Info k="Total mensuel" v={eur(s.lease.rent_hc + s.lease.charges)} strong />
            <Info k="À payer avant le" v={`${s.lease.payment_day} de chaque mois`} />
            <Info k="Dépôt de garantie" v={eur(s.lease.deposit)} />
            <Info
              k="Assurance habitation"
              v={
                ins
                  ? `Valable jusqu'au ${fr(ins)}${insDays !== null && insDays < 0 ? " — expirée" : insDays !== null && insDays <= 60 ? ` — expire dans ${insDays} jours` : ""}`
                  : "Aucune attestation déposée"
              }
              warn={insDays === null || insDays <= 60}
            />
          </dl>
          <form onSubmit={(e) => void onInsurance(e)} className="space-y-3 rounded-md border p-4">
            <h2 className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4" />
              Déposer le renouvellement de mon assurance
            </h2>
            <Label htmlFor={`u${s.leaseId}`}>Nouvelle attestation valable jusqu'au</Label>
            <Input id={`u${s.leaseId}`} name="until" type="date" required />
            <Label htmlFor={`f${s.leaseId}`}>Attestation (PDF ou photo, 5 Mo max)</Label>
            <Input
              id={`f${s.leaseId}`}
              name="file"
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              required
            />
            <Button type="submit">Envoyer l'attestation</Button>
          </form>
          <form onSubmit={(e) => void onMessage(e)} className="space-y-3 rounded-md border p-4">
            <h2 className="flex items-center gap-2 font-semibold">
              <Mail className="h-4 w-4" />
              Écrire à mon agence
            </h2>
            <Input name="subject" placeholder="Objet" required maxLength={150} aria-label="Objet" />
            <Textarea
              name="message"
              placeholder="Votre message"
              required
              maxLength={3000}
              aria-label="Message"
            />
            <Button type="submit">Envoyer par e-mail</Button>
          </form>
        </div>
      )}

      {tab === "documents" && (
        <div className="mt-5">
          {!s.documents.length && (
            <p className="text-muted-foreground">Aucun document pour le moment.</p>
          )}
          <ul className="divide-y">
            {s.documents.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <strong>{KIND[d.kind] ?? "Document"}</strong> · {d.label}
                </span>
                <Button asChild size="sm" variant="outline">
                  <a href={d.url} target="_blank" rel="noopener noreferrer">
                    <FileText />
                    Ouvrir
                  </a>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "tickets" && (
        <div className="mt-5 space-y-6">
          <form onSubmit={(e) => void onTicket(e)} className="space-y-3 rounded-md border p-4">
            <h2 className="flex items-center gap-2 font-semibold">
              <Wrench className="h-4 w-4" />
              Nouveau ticket d'intervention
            </h2>
            <Label htmlFor="t-sub">Sujet</Label>
            <Input
              id="t-sub"
              name="subject"
              required
              maxLength={150}
              placeholder="Ex. : fuite sous l'évier de la cuisine"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="t-type">Type</Label>
                <select
                  id="t-type"
                  name="type"
                  className="h-10 w-full rounded-md border bg-background px-2"
                  defaultValue="Autre"
                >
                  {TICKET_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="t-pri">Priorité</Label>
                <select
                  id="t-pri"
                  name="priority"
                  className="h-10 w-full rounded-md border bg-background px-2"
                  defaultValue="Normale"
                >
                  {TICKET_PRIORITIES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <Label htmlFor="t-desc">Description</Label>
            <Textarea
              id="t-desc"
              name="description"
              maxLength={2000}
              placeholder="Depuis quand, où, ce que vous avez déjà essayé…"
            />
            <Label htmlFor="t-av">Mes disponibilités pour une intervention</Label>
            <Textarea
              id="t-av"
              name="availability"
              maxLength={500}
              placeholder="Ex. : en semaine après 18 h, samedi matin"
            />
            <Label htmlFor="t-ph">Photos (4 maximum)</Label>
            <Input
              id="t-ph"
              name="photos"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
            />
            <Label htmlFor="t-do">Documents PDF (2 maximum)</Label>
            <Input id="t-do" name="docs" type="file" accept="application/pdf" multiple />
            <Button type="submit">Envoyer le ticket</Button>
          </form>
          <div>
            <h2 className="mb-2 font-semibold">Mes tickets</h2>
            {!s.tickets.length && <p className="text-sm text-muted-foreground">Aucun ticket.</p>}
            <ul className="divide-y text-sm">
              {s.tickets.map((t) => (
                <li key={t.id} className="py-3">
                  <strong>{t.subject}</strong> · {t.type} · {t.priority}
                  <br />
                  <span className="text-muted-foreground">
                    {fr(t.created_at)} · {t.status}
                    {t.agency_note ? ` · Réponse de l'agence : ${t.agency_note}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function Info({ k, v, strong, warn }: { k: string; v: string; strong?: boolean; warn?: boolean }) {
  return (
    <div className="rounded-md bg-muted/40 p-3">
      <dt className="text-xs text-muted-foreground">{k}</dt>
      <dd className={`mt-1 ${strong ? "text-lg font-semibold" : ""} ${warn ? "text-warning" : ""}`}>
        {v}
      </dd>
    </div>
  );
}
