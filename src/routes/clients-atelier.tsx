import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (volet Garage) dans l'espace connecté.
export const Route = createFileRoute("/clients-atelier")({
  head: () =>
    pageHead(
      "Clients de l'atelier",
      "Le fichier clients de votre garage : coordonnées, véhicules, rendez-vous et devis.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace connecté.
    </p>
  ),
});
