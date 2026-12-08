import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/conformite")({
  head: () => pageHead("Contrôle & conformité", "Livre de police, SIV, contrôle technique, prix affiché et plafond d'espèces vérifiés sur vos données."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
