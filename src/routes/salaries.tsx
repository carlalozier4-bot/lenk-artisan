import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir EmployeeFiles), comme les autres modules.
export const Route = createFileRoute("/salaries")({
  head: () => pageHead("Salariés — dossiers RH", "Fiches salariés : identité, contrat, santé et sécurité."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
