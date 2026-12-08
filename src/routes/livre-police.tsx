import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/livre-police")({
  head: () => pageHead("Livre de police & stock VO", "Registre des objets mobiliers : véhicules, VIN, vendeurs, coût de revient, marges et statut du parc."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
