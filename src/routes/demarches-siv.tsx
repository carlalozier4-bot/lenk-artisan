import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/demarches-siv")({
  head: () => pageHead("Démarches carte grise & SIV", "Déclarations d'achat sous 15 jours, changements de titulaire, non-gage et cessions."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
