import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Artisans & Créateurs) dans l'espace connecté.
export const Route = createFileRoute("/reseaux-sociaux")({
  head: () => pageHead("Réseaux sociaux", "Calendrier des publications et statistiques."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace atelier connecté.
    </p>
  ),
});
