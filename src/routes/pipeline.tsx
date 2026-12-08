import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module ImmoModule) dans l'espace connecté.
export const Route = createFileRoute("/pipeline")({
  head: () => pageHead("Pipeline & opportunités", "Suivi des acquéreurs en 5 étapes et CA pondéré."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
