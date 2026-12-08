import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/app/SessionProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { acceptInvitation } from "@/lib/team.functions";
import { pageHead } from "@/lib/page-head";
import { TermsCheckbox } from "@/components/app/TermsCheckbox";
import { TERMS_VERSION } from "@/lib/terms";

export const Route = createFileRoute("/rejoindre")({
  validateSearch: (s: Record<string, unknown>) => ({ token: typeof s["token"] === "string" ? s["token"] : "" }),
  head: () => ({ ...pageHead("Rejoindre l’équipe", "Acceptez l’invitation de votre entreprise."), meta: [...pageHead("Rejoindre l’équipe", "Acceptez l’invitation de votre entreprise.").meta, { name: "robots", content: "noindex" }] }),
  component: Rejoindre,
});

function Rejoindre() {
  const { token } = Route.useSearch(), { session, ready } = useSession(), navigate = useNavigate(), accept = useServerFn(acceptInvitation);
  const [mode, setMode] = useState<"signup" | "login">("signup"), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), started = useRef(false), [terms, setTerms] = useState(false);

  useEffect(() => {
    if (!ready || !session || !token || started.current) return;
    started.current = true;
    setBusy(true); setMessage("Validation de votre invitation…");
    accept({ data: { token } }).then(() => navigate({ to: "/mon-espace" })).catch((e) => { setMessage(e instanceof Error ? e.message : "Invitation impossible"); setBusy(false); });
  }, [ready, session, token, accept, navigate]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (mode === "signup" && !terms) { setMessage("Cochez la case pour accepter les conditions générales d’utilisation."); return; } setBusy(true); setMessage("");
    const form = new FormData(e.currentTarget), email = String(form.get("email")), password = String(form.get("password"));
    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.href, data: { terms_version: TERMS_VERSION } } });
        if (error) throw error;
        if (!data.session) setMessage("Consultez votre e-mail pour confirmer votre compte, puis rouvrez le lien d’invitation.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) { setMessage(err instanceof Error ? err.message : "Connexion indisponible"); }
    finally { setBusy(false); }
  }

  return (
    <div className="public-site flex min-h-screen flex-col items-center justify-center gap-5 p-6">
      <h1 className="text-2xl font-semibold">Rejoindre l’équipe</h1>
      {!token && <p role="alert">Ce lien est incomplet. Demandez-en un nouveau à votre responsable.</p>}
      {token && !session && ready && (
        <form onSubmit={submit} className="w-full max-w-sm space-y-3">
          <p className="text-sm text-muted-foreground">{mode === "signup" ? "Créez votre compte pour accéder à votre espace équipe." : "Connectez-vous pour accepter l’invitation."}</p>
          <div><Label htmlFor="join-email">E-mail</Label><Input id="join-email" name="email" type="email" autoComplete="email" required /></div>
          <div><Label htmlFor="join-password">Mot de passe</Label><Input id="join-password" name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required /></div>
          {mode === "signup" && <TermsCheckbox id="terms-join" checked={terms} onChange={setTerms} />}
          <Button className="w-full" disabled={busy || (mode === "signup" && !terms)}>{mode === "signup" ? "Créer mon compte" : "Me connecter"}</Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => setMode(mode === "signup" ? "login" : "signup")}>{mode === "signup" ? "J’ai déjà un compte" : "Créer un compte"}</Button>
        </form>
      )}
      {message && <p role="status" className="max-w-sm text-center text-sm">{message}</p>}
    </div>
  );
}
