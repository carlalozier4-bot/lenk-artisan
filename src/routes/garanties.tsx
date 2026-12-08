import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Automobile) dans l'espace connecté.
export const Route = createFileRoute("/garanties")({
  head: () => pageHead("Suivi des garanties VO", "Garantie légale de conformité et extensions commerciales, sinistres et échéances."),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace négoce connecté.
    </p>
  ),
});
