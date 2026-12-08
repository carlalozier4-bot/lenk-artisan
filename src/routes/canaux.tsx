import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/canaux")({
  head: () =>
    pageHead(
      "Canaux & commissions",
      "Airbnb, Booking.com, Abritel, direct : commissions et taxe de séjour.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace établissement connecté.
    </p>
  ),
});
