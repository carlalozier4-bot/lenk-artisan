import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/messages")({
  head: () =>
    pageHead(
      "Messages voyageurs",
      "Modèles de messages de confirmation, d'arrivée et de remerciement.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace établissement connecté.
    </p>
  ),
});
