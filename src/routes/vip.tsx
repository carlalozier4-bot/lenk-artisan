import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (ImmoVipManager) dans l'espace connecté.
export const Route = createFileRoute("/vip")({
  head: () => pageHead("Espaces VIP", "Liens privés de suivi pour vendeurs, bailleurs et acquéreurs."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
