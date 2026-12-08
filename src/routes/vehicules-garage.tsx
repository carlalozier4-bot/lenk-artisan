import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (volet Garage) dans l'espace connecté.
export const Route = createFileRoute("/vehicules-garage")({
  head: () =>
    pageHead(
      "Véhicules de courtoisie & location",
      "Vos véhicules prêtés pendant les travaux ou loués.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace connecté.
    </p>
  ),
});
