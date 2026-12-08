import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Hôtellerie) dans l'espace connecté.
export const Route = createFileRoute("/intervenants")({
  head: () => pageHead("Intervenants", "Donnez un accès à vos équipes de ménage, de maintenance et d'accueil."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace établissement connecté.</p>,
});
