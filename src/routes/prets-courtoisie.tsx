import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (volet Garage) dans l'espace connecté.
export const Route = createFileRoute("/prets-courtoisie")({
  head: () =>
    pageHead(
      "Prêts de courtoisie",
      "Prêts de véhicules de courtoisie : client, kilométrage, carburant, état.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace connecté.
    </p>
  ),
});
