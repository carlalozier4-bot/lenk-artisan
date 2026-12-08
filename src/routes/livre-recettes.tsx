import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir LedgerWorkspace), comme les autres modules.
export const Route = createFileRoute("/livre-recettes")({
  head: () => pageHead("Livre de comptes", "Recettes, achats, journal bancaire et analyse IA de vos relevés."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
