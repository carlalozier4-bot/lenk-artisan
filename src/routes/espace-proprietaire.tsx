import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Building2, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  acceptOwnerInvite,
  claimOwnerInvite,
  claimOwnerPayment,
  startOwnerCheckout,
  decideMyQuote,
  getMyOwnerDocUrl,
  getOwnerSpaces,
} from "@/lib/immo-owner-account.functions";
import { portalTokenSchema } from "@/lib/client-portal";
import { pageHead } from "@/lib/page-head";
import { ChangePassword } from "@/components/app/ChangePassword";
import { InstallApp } from "@/components/app/InstallApp";
import { OwnerSpaceView } from "@/components/app/OwnerSpaceView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const title = "Espace propriétaire";
const desc = "Accès privé à vos biens en gestion, loyers, devis à valider et comptes rendus.";
export const Route = createFileRoute("/espace-proprietaire")({
  head: () => ({
    ...pageHead(title, desc),
    meta: [
      ...pageHead(title, desc).meta,
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: OwnerPage,
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

function OwnerPage() {
  const accept = useServerFn(acceptOwnerInvite),
    claimFn = useServerFn(claimOwnerInvite),
    load = useServerFn(getOwnerSpaces),
    decide = useServerFn(decideMyQuote),
    docUrl = useServerFn(getMyOwnerDocUrl),
    claimPay = useServerFn(claimOwnerPayment),
    checkout = useServerFn(startOwnerCheckout);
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
  // Retour du paiement : l'ouverture de l'accès arrive par notification de Stripe, quelques secondes plus tard.
  useEffect(() => {
    if (!signed || !new URLSearchParams(window.location.search).get("paye")) return;
    const t = setInterval(() => void space.refetch(), 3000);
    const stop = setTimeout(() => clearInterval(t), 60000);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signed]);
  const space = useQuery({ queryKey: ["owner-space"], queryFn: () => load(), enabled: signed });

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
    await qc.invalidateQueries({ queryKey: ["owner-space"] });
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
    qc.removeQueries({ queryKey: ["owner-space"] });
  }

  return (
    <div className="public-site min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
          <span className="flex items-center gap-2 font-semibold">
            <Building2 className="text-primary" />
            LENK OS
          </span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <LockKeyhole className="h-4 w-4" />
            Espace propriétaire privé
            {signed && (
              <button type="button" className="ml-3 underline" onClick={() => void signOut()}>
                Me déconnecter
              </button>
            )}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">
        <InstallApp label="Installer l’espace propriétaire" />
        {!signed || invite ? (
          <div className="mx-auto max-w-lg py-10">
            <h1 className="text-3xl font-semibold">Votre espace propriétaire</h1>
            {signed && invite && (
              <div className="mt-8 space-y-3 rounded-lg border p-4 text-sm">
                <p>
                  Vous êtes déjà connecté avec un autre compte sur cet appareil. Pour ouvrir votre
                  espace propriétaire, déconnectez-vous puis créez votre mot de passe.
                </p>
                <Button onClick={() => void signOut()}>Me déconnecter et continuer</Button>
              </div>
            )}
            {!signed && invite && (
              <form className="mt-8 space-y-4" onSubmit={(e) => void create(e)}>
                <p className="text-sm text-muted-foreground">
                  Créez votre mot de passe. Votre identifiant sera l'adresse e-mail que votre agence
                  a indiquée pour vous.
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
            {!signed && (!invite || loginEmail) && (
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
                Aucun espace n'est relié à ce compte (ou l'accès a été retiré). Contactez votre
                agence.
              </p>
            )}
            {space.data?.map((s) => (
              <section key={`${s.companyId}|${s.ownerName}`} className="space-y-6">
                <header>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                    {s.agency.name}
                  </p>
                  <h1 className="text-2xl font-semibold">Propriétaire · {s.ownerName}</h1>
                </header>
                {s.locked?.suspended ? (
                  <div role="status" className="space-y-2 rounded-xl border-2 bg-card p-6">
                    <h2 className="text-lg font-semibold">Espace momentanément suspendu</h2>
                    <p className="text-sm text-muted-foreground">
                      Votre agence a suspendu temporairement l'accès à cet espace. Vos données sont
                      conservées. Contactez {s.agency.name}
                      {s.agency.phone ? ` au ${s.agency.phone}` : ""}
                      {s.agency.email ? ` (${s.agency.email})` : ""} pour le rétablir.
                    </p>
                  </div>
                ) : s.locked ? (
                  <div className="space-y-4 rounded-xl border-2 border-primary/40 bg-card p-6">
                    <h2 className="text-lg font-semibold">
                      {s.locked.expired ? "Votre accès est à renouveler" : "Activez votre espace"}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      L'accès à votre espace propriétaire (loyers, comptes rendus, devis et
                      documents) est de{" "}
                      <strong>
                        {(s.locked.priceCents / 100).toLocaleString("fr-FR", {
                          style: "currency",
                          currency: "EUR",
                        })}{" "}
                        TTC par an
                      </strong>
                      , à régler directement à {s.agency.name}.
                    </p>
                    {s.locked.online ? (
                      <Button
                        onClick={() =>
                          void checkout({
                            data: {
                              companyId: s.companyId,
                              ownerName: s.ownerName,
                              origin: window.location.origin,
                            },
                          })
                            .then((r) => window.location.assign(r.url))
                            .catch((e: unknown) => setMsg(errMsg(e)))
                        }
                      >
                        Payer mon accès par carte
                        <ArrowRight />
                      </Button>
                    ) : s.locked.paymentUrl ? (
                      <Button asChild>
                        <a href={s.locked.paymentUrl} target="_blank" rel="noopener noreferrer">
                          Payer mon accès
                          <ArrowRight />
                        </a>
                      </Button>
                    ) : (
                      <p className="text-sm">
                        Contactez votre agence pour régler :{" "}
                        {[s.agency.phone, s.agency.email].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    {s.locked.online ? (
                      <p className="text-xs text-muted-foreground">
                        Votre accès s'ouvre automatiquement dès que le paiement est confirmé.
                      </p>
                    ) : s.locked.claimed ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        Merci : l'agence a été prévenue et ouvrira votre accès dès qu'elle aura
                        constaté le paiement.
                      </p>
                    ) : (
                      <Button
                        variant="outline"
                        onClick={() =>
                          void claimPay({
                            data: { companyId: s.companyId, ownerName: s.ownerName },
                          }).then(() => space.refetch())
                        }
                      >
                        J'ai réglé
                      </Button>
                    )}
                  </div>
                ) : (
                  s.owner && (
                    <OwnerSpaceView
                      owner={s.owner}
                      agency={s.agency}
                      decide={(ticketId, decision, comment) =>
                        decide({
                          data: {
                            companyId: s.companyId,
                            ownerName: s.ownerName,
                            ticketId,
                            decision,
                            comment,
                          },
                        })
                      }
                      docUrl={(id) =>
                        docUrl({ data: { companyId: s.companyId, ownerName: s.ownerName, id } })
                      }
                    />
                  )
                )}
                <p className="border-t pt-3 text-xs text-muted-foreground">
                  {[s.agency.name, s.agency.address, s.agency.phone, s.agency.email]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
