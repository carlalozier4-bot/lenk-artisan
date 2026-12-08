import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace dans l'espace agence connecté.
export const Route = createFileRoute("/catalogue")({
  head: () =>
    pageHead(
      "Catalogue des annonces",
      "Toutes les annonces de location et de vente regroupées, sans doublons.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace agence connecté.
    </p>
  ),
});
