import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/tiers")({
  head: () => pageHead("Acquéreurs, cédants & fournisseurs", "Fichier des tiers avec justificatif d'identité pour le livre de police."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
