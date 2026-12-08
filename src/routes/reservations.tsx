import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/reservations")({
  head: () =>
    pageHead(
      "Réservations & séjours",
      "Réservations, prix par saison, taxe de séjour, commissions et paiements.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace établissement connecté.
    </p>
  ),
});
