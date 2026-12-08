import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/annonces")({
  head: () => pageHead("Annonces", "Annonces Leboncoin, La Centrale et site, rédigées avec l'aide de l'IA."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
