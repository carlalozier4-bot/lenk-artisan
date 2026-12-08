import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir LivePunches), comme les autres modules.
export const Route = createFileRoute("/pointages-direct")({
  head: () => pageHead("Pointages en direct", "Suivez les pointages horodatés de vos salariés."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
