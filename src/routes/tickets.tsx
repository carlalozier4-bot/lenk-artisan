import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace dans l'espace agence connecté.
export const Route = createFileRoute("/tickets")({
  head: () =>
    pageHead(
      "Tickets d'intervention",
      "Problèmes signalés par les locataires, à valider et suivre.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace agence connecté.
    </p>
  ),
});
