import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir TvaWorkspace), comme les autres modules.
export const Route = createFileRoute("/tva")({
  head: () => pageHead("Déclaration de TVA", "Guide pas à pas et montants préremplis pour déposer sa déclaration de TVA CA3."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
