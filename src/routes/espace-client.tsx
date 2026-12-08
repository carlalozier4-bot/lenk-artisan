import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Car, LockKeyhole } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  acceptAutoClientInvite,
  claimAutoClientInvite,
  getAutoClientSpaces,
} from "@/lib/auto-vip.functions";
import { portalTokenSchema } from "@/lib/client-portal";
import { pageHead } from "@/lib/page-head";
import { ChangePassword } from "@/components/app/ChangePassword";
import { InstallApp } from "@/components/app/InstallApp";
import { AutoClientSpaceView } from "@/components/app/AutoClientSpaceView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const title = "Mon espace client automobile";
const desc =
  "Accès privé au suivi de votre achat, de votre dépôt-vente ou de votre parc de véhicules.";
export const Route = createFileRoute("/espace-client")({
  head: () => ({
    ...pageHead(title, desc),
    meta: [
      ...pageHead(title, desc).meta,
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ClientPage,
});

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Action impossible");

function ClientPage() {
  const accept = useServerFn(acceptAutoClientInvite),
    claimFn = useServerFn(claimAutoClientInvite),
    load = useServerFn(getAutoClientSpaces);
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
  const space = useQuery({ queryKey: ["client-space"], queryFn: () => load(), enabled: signed });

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
    await qc.invalidateQueries({ queryKey: ["client-space"] });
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
    qc.removeQueries({ queryKey: ["client-space"] });
  }
  const spaces = space.data ?? [];

  return (
    <div className="public-site min-h-screen">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-5">
          <span className="flex items-center gap-2 font-semibold">
            <Car className="text-primary" />
            LENK OS
          </span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <LockKeyhole className="h-4 w-4" />
            Espace privé
            {signed && (
              <button type="button" className="ml-3 underline" onClick={() => void signOut()}>
                Me déconnecter
              </button>
            )}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-8">
        <InstallApp label="Installer mon espace" />
        {!signed || invite ? (
          <div className="mx-auto max-w-lg py-10">
            <h1 className="text-3xl font-semibold">Votre espace de suivi</h1>
            {signed && invite && (
              <div className="mt-8 space-y-3 rounded-lg border p-4 text-sm">
                <p>
                  Vous êtes déjà connecté avec un autre compte sur cet appareil. Pour ouvrir votre
                  espace, déconnectez-vous puis créez votre mot de passe.
                </p>
                <Button onClick={() => void signOut()}>Me déconnecter et continuer</Button>
              </div>
            )}
            {!signed && invite && (
              <form className="mt-8 space-y-4" onSubmit={(e) => void create(e)}>
                <p className="text-sm text-muted-foreground">
                  Créez votre mot de passe. Votre identifiant sera l'adresse e-mail que votre
                  négociant a indiquée pour vous.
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
            {space.data && spaces.length === 0 && (
              <p className="text-muted-foreground">
                Aucun espace n'est relié à ce compte (ou l'accès a été retiré). Contactez votre
                négociant.
              </p>
            )}
            {spaces.map((s, i) => (
              <AutoClientSpaceView key={i} data={s} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
