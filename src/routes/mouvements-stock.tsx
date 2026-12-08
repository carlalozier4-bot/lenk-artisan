import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Artisans & Créateurs) dans l'espace connecté.
export const Route = createFileRoute("/mouvements-stock")({
  head: () => pageHead("Mouvements de stock", "Achats, utilisations et ajustements."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace atelier connecté.
    </p>
  ),
});
