import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (volet Garage) dans l'espace connecté.
export const Route = createFileRoute("/partenaires")({
  head: () =>
    pageHead(
      "Fournisseurs & partenaires",
      "Fournisseurs de pièces, peinture, pneus, dépanneurs, assureurs et experts.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace connecté.
    </p>
  ),
});
