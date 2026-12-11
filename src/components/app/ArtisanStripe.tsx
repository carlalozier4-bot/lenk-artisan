import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, Status } from "./ui";
import { connectArtStripe, refreshArtStripe } from "@/lib/artisan.functions";
import type { Company } from "@/types/btp";

/** Encaisser par carte : compte Stripe de l'artisane (l'argent arrive directement chez elle). */
export function ArtisanStripePanel({ company }: { company: Company }) {
  const connect = useServerFn(connectArtStripe),
    refresh = useServerFn(refreshArtStripe);
  const st = useQuery({
    queryKey: ["art-stripe", company.id],
    queryFn: () => refresh({ data: { companyId: company.id } }),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("stripe") === "retour"
    )
      void st.refetch();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function go() {
    setBusy(true);
    setError("");
    try {
      const { url } = await connect({
        data: { companyId: company.id, origin: window.location.origin },
      });
      window.location.href = url;
    } catch (e) {
      setError(
        e instanceof Error && /STRIPE_SECRET_KEY|clé|key/i.test(e.message)
          ? "Le paiement par carte n'est pas encore activé sur le logiciel (clé Stripe de la plateforme à ajouter)."
          : e instanceof Error
            ? e.message
            : "Connexion impossible",
      );
      setBusy(false);
    }
  }
  const ok = st.data?.chargesEnabled;
  const d = st.data as
    { direct?: boolean; missing?: string[]; livemode?: boolean; error?: string } | undefined;
  return (
    <Panel
      title="Paiement par carte (Stripe)"
      subtitle="Précommandes du site et commandes payées par carte : l'argent arrive sur votre compte Stripe, la commande passe « Payé » et la facture part toute seule."
    >
      <div className="space-y-3 p-5 text-sm">
        <p>
          État :{" "}
          {st.isPending ? (
            "vérification…"
          ) : ok ? (
            <Status tone="success">prêt à encaisser</Status>
          ) : d?.direct ? (
            <Status tone="warning">clé Stripe à vérifier</Status>
          ) : st.data?.connected ? (
            <Status tone="warning">compte à compléter</Status>
          ) : (
            <Status tone="neutral">non connecté</Status>
          )}
        </p>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>
            Précommande sur votre formulaire ou votre site → la cliente paie tout de suite par
            carte.
          </li>
          <li>
            Commande prise à la main → bouton carte bancaire sur la ligne : un lien de paiement est
            copié, à lui envoyer.
          </li>
        </ul>
        {d?.direct && (
          <p className="text-muted-foreground">
            Compte Stripe relié directement (clé saisie dans Netlify)
            {ok ? (d.livemode ? " · mode réel" : " · mode test") : ""}.
            {d.missing && d.missing.length > 0 && (
              <> Variable(s) à compléter dans Netlify : {d.missing.join(", ")}.</>
            )}
            {d.error && <> Stripe refuse la clé : {d.error}</>}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {!ok && !d?.direct && (
          <Button onClick={() => void go()} disabled={busy}>
            <CreditCard />{" "}
            {st.data?.connected
              ? "Terminer l'ouverture du compte Stripe"
              : "Connecter mon compte Stripe"}
          </Button>
        )}
      </div>
    </Panel>
  );
}
