import { useEffect, useRef, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/components/app/SessionProvider";
import { TermsCheckbox } from "@/components/app/TermsCheckbox";
import { acceptTerms, getTermsStatus } from "@/lib/terms.functions";
import { TERMS_VERSION, TERMS_VERSION_LABEL } from "@/lib/terms";

const EXEMPT = ["/sejour", "/reserver", "/cgu", "/tarifs", "/client-portal", "/signer", "/auth/callback"];

/**
 * Filet de sécurité : toute personne connectée qui n'a pas accepté la version en vigueur des CGU
 * (connexion Google, ancien compte, nouvelle version) doit le faire avant de continuer.
 * Si la case a déjà été cochée à l'inscription, l'acceptation est enregistrée automatiquement.
 */
export function TermsGate() {
  const { session, ready } = useSession(), queryClient = useQueryClient();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const status = useServerFn(getTermsStatus), accept = useServerFn(acceptTerms);
  const userId = session?.user.id ?? null;
  const [checked, setChecked] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const auto = useRef<string | null>(null);
  const q = useQuery({ queryKey: ["terms-status", userId], queryFn: () => status(), enabled: ready && !!userId, staleTime: 5 * 60_000 });
  const needs = !!userId && q.data?.accepted === false;
  const signedUpWithBox = session?.user.user_metadata?.["terms_version"] === TERMS_VERSION;

  async function record(source: "inscription" | "connexion") {
    setBusy(true); setError("");
    try { await accept({ data: { version: TERMS_VERSION, source } }); await queryClient.invalidateQueries({ queryKey: ["terms-status", userId] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Acceptation non enregistrée."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (needs && signedUpWithBox && userId && auto.current !== userId) { auto.current = userId; void record("inscription"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needs, signedUpWithBox, userId]);

  if (!needs || signedUpWithBox || EXEMPT.some((p) => path.startsWith(p))) return null;
  return (
    <Dialog open onOpenChange={() => undefined}>
      <DialogContent onPointerDownOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Conditions générales d’utilisation</DialogTitle>
          <DialogDescription>Pour continuer à utiliser LENK OS, merci d’accepter les conditions générales d’utilisation. {TERMS_VERSION_LABEL}.</DialogDescription>
        </DialogHeader>
        <TermsCheckbox id="terms-gate" checked={checked} onChange={setChecked} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button type="button" variant="ghost" onClick={() => void supabase.auth.signOut()}>Me déconnecter</Button>
          <Button type="button" disabled={!checked || busy} onClick={() => void record("connexion")}>{busy ? "Enregistrement…" : "J’accepte et je continue"}</Button>
        </div>
        <p className="text-xs text-muted-foreground">Votre acceptation est enregistrée avec la date et l’heure. <Link to="/cgu" target="_blank" className="underline">Lire les CGU</Link></p>
      </DialogContent>
    </Dialog>
  );
}
