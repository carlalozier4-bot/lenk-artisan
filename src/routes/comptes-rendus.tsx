import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir ReportsWorkspace), comme les autres modules.
export const Route = createFileRoute("/comptes-rendus")({
  head: () => pageHead("Comptes rendus de chantier", "Comptes rendus de journée à valider avant publication au client."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
