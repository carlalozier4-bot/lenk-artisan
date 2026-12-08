import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/arrivees-departs")({
  head: () =>
    pageHead(
      "Check-in, check-out & cautions",
      "États des lieux d'entrée et de sortie, clés et cautions.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace établissement connecté.
    </p>
  ),
});
