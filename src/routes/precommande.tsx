import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pageHead } from "@/lib/page-head";

/**
 * Formulaire public de précommande, de liste d'attente et de demande de devis (remplace le Google Form du classeur).
 * Lien à partager en bio : /precommande?b=<identifiant de la boutique>. Tout passe par /api/boutique.
 */
export const Route = createFileRoute("/precommande")({
  validateSearch: (s: Record<string, unknown>) => ({ b: typeof s["b"] === "string" ? s["b"] : "", paye: s["paye"] === "1" || s["paye"] === 1 ? "1" : s["paye"] === "0" || s["paye"] === 0 ? "0" : undefined }),
  head: () => pageHead("Précommande", "Réservez votre création artisanale."),
  component: Precommande,
});

type Product = {
  cle: string;
  nom: string;
  type: string;
  prix: number | null;
  edition_limitee: boolean;
  stock: number;
  total: number;
};
type Catalog = { ok: boolean; boutique?: string; produits?: Product[]; raison?: string };
const euro = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const REASONS: Record<string, string> = {
  stock:
    "Désolée, il ne reste plus assez d'exemplaires. Vous pouvez vous inscrire sur la liste d'attente.",
  email: "Cette adresse e-mail ne semble pas valide.",
  coffret: "Choisissez une création.",
  trop: "Trop d'envois depuis cette adresse : réessayez dans une heure.",
  boutique: "Cette boutique n'est pas ouverte pour le moment.",
};

function Precommande() {
  const { b, paye } = Route.useSearch();
  const [cat, setCat] = useState<Catalog | null>(null);
  const [kind, setKind] = useState<"precommande" | "attente" | "devis">("precommande");
  const [product, setProduct] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const api = `/api/boutique?b=${encodeURIComponent(b)}`;
  useEffect(() => {
    if (!b) {
      setCat({ ok: false, raison: "boutique" });
      return;
    }
    fetch(api)
      .then((r) => r.json() as Promise<Catalog>)
      .then(setCat)
      .catch(() => setCat({ ok: false, raison: "boutique" }));
  }, [api, b]);
  const items = (cat?.produits ?? []).filter((p) => p.type !== "Accessoire");
  const extras = (cat?.produits ?? []).filter((p) => p.type === "Accessoire" && p.prix !== null);
  const chosen = items.find((p) => p.cle === product);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    const body =
      kind === "devis"
        ? {
            type: "devis",
            demande: get("demande"),
            occasion: get("occasion"),
            date: get("date"),
            pieces: get("pieces"),
            idee: get("idee"),
            budget: get("budget"),
            prenom: get("prenom"),
            email: get("email"),
            site_web: get("site_web"),
          }
        : {
            type: kind === "attente" ? "attente" : "precommande",
            source: "Formulaire",
            coffret: product,
            quantite: get("quantite"),
            prenom: get("prenom"),
            nom: get("nom"),
            email: get("email"),
            telephone: get("telephone"),
            adresse: get("adresse"),
            ville: get("ville"),
            pour: get("pour"),
            message: get("message"),
            options,
            site_web: get("site_web"),
          };
    try {
      const r = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const res = (await r.json()) as { ok: boolean; raison?: string; type?: string; paiement?: string };
      if (!res.ok) {
        setError(REASONS[res.raison ?? ""] ?? "L'envoi n'a pas abouti, réessayez.");
        return;
      }
      if (res.paiement) {
        window.location.href = res.paiement;
        return;
      }
      setDone(
        kind === "devis"
          ? "Merci ! Votre demande de devis est bien arrivée. Je vous réponds très vite par e-mail."
          : kind === "attente"
            ? "Merci ! Vous êtes sur la liste d'attente : je vous préviens dès que la création revient."
            : "Merci ! Votre précommande est bien enregistrée. Je vous envoie très vite le lien de paiement par e-mail. Elle est validée à réception du paiement.",
      );
    } catch {
      setError("L'envoi n'a pas abouti, vérifiez votre connexion et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="public-site min-h-screen">
      <main className="mx-auto max-w-xl px-5 py-12">
        <h1 className="text-3xl font-semibold">{cat?.boutique || "Précommande"}</h1>
        {paye === "1" && (
          <div role="status" className="mt-6 rounded-2xl border bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-3">Merci ! Votre paiement est bien reçu. Vous recevrez votre facture par e-mail.</p>
          </div>
        )}
        {paye === "0" && <p role="alert" className="mt-6 text-sm">Le paiement n'a pas été finalisé. Votre précommande est enregistrée : je vous renvoie un lien de paiement.</p>}
        {paye === "1" && (
          <div role="status" className="mt-6 rounded-2xl border bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-3">Merci ! Votre paiement est bien reçu. Votre facture arrive par e-mail.</p>
          </div>
        )}
        {paye === "0" && (
          <p role="alert" className="mt-6 text-sm">
            Le paiement n'a pas été finalisé. Votre précommande reste enregistrée : vous recevrez un lien de paiement.
          </p>
        )}
        {!cat ? (
          <p role="status" className="mt-6 text-sm">
            Chargement…
          </p>
        ) : !cat.ok ? (
          <p role="alert" className="mt-6 text-sm">
            {REASONS[cat.raison ?? "boutique"]}
          </p>
        ) : done ? (
          <div role="status" className="mt-8 rounded-2xl border bg-card p-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
            <p className="mt-4">{done}</p>
          </div>
        ) : (
          <>
            <div
              role="radiogroup"
              aria-label="Que souhaitez-vous ?"
              className="mt-6 flex flex-wrap gap-2"
            >
              {(
                [
                  ["precommande", "Précommander"],
                  ["attente", "Liste d'attente"],
                  ["devis", "Demande de devis"],
                ] as const
              ).map(([k, l]) => (
                <Button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  variant={kind === k ? "default" : "outline"}
                  onClick={() => {
                    setKind(k);
                    setError("");
                  }}
                >
                  {l}
                </Button>
              ))}
            </div>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <input
                type="text"
                name="site_web"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />
              {kind !== "devis" ? (
                <>
                  <div>
                    <Label htmlFor="p-product">Création *</Label>
                    <select
                      id="p-product"
                      required
                      className="native-select mt-2 w-full"
                      value={product}
                      onChange={(e) => setProduct(e.target.value)}
                    >
                      <option value="">Choisissez…</option>
                      {items.map((p) => (
                        <option
                          key={p.cle}
                          value={p.cle}
                          disabled={kind === "precommande" && p.stock < 1}
                        >
                          {p.nom}
                          {p.prix !== null ? ` · ${euro(p.prix)}` : ""}
                          {p.edition_limitee ? " · édition limitée" : ""}
                          {kind === "precommande"
                            ? p.stock < 1
                              ? " · épuisé"
                              : ` · ${p.stock} restant(s)`
                            : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  {kind === "precommande" && (
                    <>
                      <div>
                        <Label htmlFor="p-qty">Quantité</Label>
                        <select id="p-qty" name="quantite" className="native-select mt-2 w-full">
                          {Array.from(
                            { length: Math.max(1, Math.min(5, chosen?.stock ?? 1)) },
                            (_, i) => i + 1,
                          ).map((n) => (
                            <option key={n}>{n}</option>
                          ))}
                        </select>
                      </div>
                      {extras.length > 0 && (
                        <fieldset>
                          <legend className="text-sm font-medium">Ajouter un accessoire</legend>
                          <div className="mt-2 space-y-2">
                            {extras.map((x) => (
                              <label key={x.cle} className="flex items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  disabled={x.stock < 1}
                                  checked={options.includes(x.cle)}
                                  onChange={(e) =>
                                    setOptions((o) =>
                                      e.target.checked
                                        ? [...o, x.cle]
                                        : o.filter((k) => k !== x.cle),
                                    )
                                  }
                                />
                                {x.nom}
                                {x.prix !== null ? ` · ${euro(x.prix)}` : ""}
                                {x.stock < 1 ? " · épuisé" : ""}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                    </>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="p-first">Prénom *</Label>
                      <Input id="p-first" name="prenom" required className="mt-2" />
                    </div>
                    <div>
                      <Label htmlFor="p-last">Nom</Label>
                      <Input id="p-last" name="nom" className="mt-2" />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="p-email">E-mail *</Label>
                    <Input id="p-email" name="email" type="email" required className="mt-2" />
                  </div>
                  {kind === "precommande" && (
                    <>
                      <div>
                        <Label htmlFor="p-tel">Téléphone (facultatif)</Label>
                        <Input id="p-tel" name="telephone" type="tel" className="mt-2" />
                      </div>
                      <div>
                        <Label htmlFor="p-addr">Adresse postale *</Label>
                        <Input id="p-addr" name="adresse" required className="mt-2" />
                      </div>
                      <div>
                        <Label htmlFor="p-city">Code postal et ville *</Label>
                        <Input id="p-city" name="ville" required className="mt-2" />
                      </div>
                      <div>
                        <Label htmlFor="p-for">C'est un cadeau ? Pour qui (carte)</Label>
                        <Input id="p-for" name="pour" className="mt-2" />
                      </div>
                      <div>
                        <Label htmlFor="p-msg">Un mot pour nous (facultatif)</Label>
                        <Textarea id="p-msg" name="message" rows={3} className="mt-2" />
                      </div>
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="d-req">Demande *</Label>
                      <select
                        id="d-req"
                        name="demande"
                        required
                        className="native-select mt-2 w-full"
                      >
                        <option>Sur mesure</option>
                        <option>Événement</option>
                        <option>Cadeaux d'entreprise</option>
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="d-occ">Occasion</Label>
                      <Input
                        id="d-occ"
                        name="occasion"
                        placeholder="Mariage, baptême…"
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="d-date">Date souhaitée</Label>
                      <Input id="d-date" name="date" type="date" className="mt-2" />
                    </div>
                    <div>
                      <Label htmlFor="d-pieces">Nombre de pièces</Label>
                      <Input
                        id="d-pieces"
                        name="pieces"
                        type="number"
                        min={1}
                        defaultValue={1}
                        className="mt-2"
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="d-idea">Ce que vous imaginez</Label>
                    <Textarea id="d-idea" name="idee" rows={4} className="mt-2" />
                  </div>
                  <div>
                    <Label htmlFor="d-budget">Budget</Label>
                    <Input id="d-budget" name="budget" className="mt-2" />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="d-first">Prénom *</Label>
                      <Input id="d-first" name="prenom" required className="mt-2" />
                    </div>
                    <div>
                      <Label htmlFor="d-email">E-mail *</Label>
                      <Input id="d-email" name="email" type="email" required className="mt-2" />
                    </div>
                  </div>
                </>
              )}
              <p className="text-xs text-muted-foreground">
                Vos coordonnées servent uniquement à traiter votre demande et à vous contacter à son
                sujet.
              </p>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy
                  ? "Envoi…"
                  : kind === "devis"
                    ? "Envoyer ma demande"
                    : kind === "attente"
                      ? "M'inscrire sur la liste d'attente"
                      : "Envoyer ma précommande"}
              </Button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
