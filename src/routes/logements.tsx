import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/logements")({
  head: () =>
    pageHead(
      "Hébergements",
      "Gîtes, chambres, lodges : capacité, prix de base, ménage et caution.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace établissement connecté.
    </p>
  ),
});
