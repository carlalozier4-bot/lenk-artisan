import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Artisans & Créateurs) dans l'espace connecté.
export const Route = createFileRoute("/tests-qualite")({
  head: () => pageHead("Tests de combustion", "Essais de mèche et diagnostic."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace atelier connecté.
    </p>
  ),
});
