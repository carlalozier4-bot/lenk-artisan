import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pageHead } from "@/lib/page-head";

/**
 * Rétractation en ligne (fonctionnalité obligatoire depuis le 19 juin 2026 pour les contrats conclus en ligne).
 * Lien à mettre sur le site de l'artisane : /retractation?b=<identifiant de la boutique>.
 */
export const Route = createFileRoute("/retractation")({
  validateSearch: (s: Record<string, unknown>) => ({ b: typeof s["b"] === "string" ? s["b"] : "" }),
  head: () => pageHead("Me rétracter", "Exercer votre droit de rétractation en ligne."),
  component: Retractation,
});

const REASONS: Record<string, string> = {
  email: "Cette adresse e-mail ne semble pas valide.",
  produits: "Indiquez le numéro de commande ou les produits concernés.",
  trop: "Trop d'envois depuis cette adresse : réessayez dans une heure.",
  boutique: "Boutique introuvable : utilisez le lien donné sur le site.",
};

function Retractation() {
  const { b } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ ref: string; recu_le: string } | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries(
      [
        "prenom",
        "nom",
        "email",
        "commande",
        "produits",
        "commande_le",
        "recu_le",
        "adresse",
        "message",
        "site_web",
      ].map((k) => [k, String(f.get(k) ?? "")]),
    );
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/boutique?b=${encodeURIComponent(b)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, type: "retractation" }),
      });
      const res = (await r.json()) as {
        ok: boolean;
        raison?: string;
        ref?: string;
        recu_le?: string;
      };
      if (!res.ok) {
        setError(REASONS[res.raison ?? ""] ?? "L'envoi n'a pas abouti, réessayez.");
        return;
      }
      setDone({ ref: res.ref ?? "", recu_le: res.recu_le ?? "" });
    } catch {
      setError("Problème de connexion, réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Me rétracter</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Vous avez 14 jours après la réception de votre commande pour vous rétracter, sans avoir à
        vous justifier. Les créations sur mesure ne sont pas concernées. Un coffret renvoyé fermé ou une
        bougie jamais allumée est remboursé en entier. Une bougie allumée ou un fondant entamé a perdu de sa
        valeur : le remboursement est alors diminué de cette perte (article L221-23 du Code de la
        consommation).
      </p>
      {done ? (
        <div role="status" className="mt-6 rounded-2xl border bg-card p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
          <p className="mt-3 font-medium">Votre rétractation est enregistrée.</p>
          <p className="mt-1 text-sm">
            Référence <strong>{done.ref}</strong>, reçue le {done.recu_le}. Un accusé de réception
            vous est envoyé par e-mail : conservez-le.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Renvoyez le produit complet, non utilisé et dans son emballage d'origine, dans les 14
            jours. Vous serez remboursée dans les 14 jours suivant votre demande, et au plus tard à
            réception du produit.
          </p>
        </div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="mt-6 space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="r-prenom">Prénom</Label>
              <Input
                id="r-prenom"
                name="prenom"
                required
                maxLength={60}
                autoComplete="given-name"
              />
            </div>
            <div>
              <Label htmlFor="r-nom">Nom</Label>
              <Input id="r-nom" name="nom" maxLength={60} autoComplete="family-name" />
            </div>
          </div>
          <div>
            <Label htmlFor="r-email">E-mail utilisé pour la commande</Label>
            <Input
              id="r-email"
              name="email"
              type="email"
              required
              maxLength={120}
              autoComplete="email"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="r-commande">N° de commande ou de facture</Label>
              <Input
                id="r-commande"
                name="commande"
                maxLength={40}
                placeholder="Ex. CMD-2027-004"
              />
            </div>
            <div>
              <Label htmlFor="r-produits">Produits concernés</Label>
              <Input
                id="r-produits"
                name="produits"
                maxLength={500}
                placeholder="Ex. Coffret Zeste"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="r-cmd">Commandé le</Label>
              <Input id="r-cmd" name="commande_le" type="date" />
            </div>
            <div>
              <Label htmlFor="r-recu">Reçu le</Label>
              <Input id="r-recu" name="recu_le" type="date" />
            </div>
          </div>
          <div>
            <Label htmlFor="r-adresse">Adresse (facultatif)</Label>
            <Input id="r-adresse" name="adresse" maxLength={300} autoComplete="street-address" />
          </div>
          <div>
            <Label htmlFor="r-msg">Message (facultatif)</Label>
            <Textarea id="r-msg" name="message" rows={3} maxLength={1000} />
          </div>
          <input
            type="text"
            name="site_web"
            tabIndex={-1}
            autoComplete="off"
            className="hidden"
            aria-hidden="true"
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={busy || !b} className="w-full">
            {busy ? "Envoi…" : "Confirmer ma rétractation"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Vos informations servent uniquement à traiter votre rétractation et votre remboursement.
          </p>
        </form>
      )}
    </main>
  );
}
