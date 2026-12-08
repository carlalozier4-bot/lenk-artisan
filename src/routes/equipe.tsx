import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir TeamAccess), comme les autres modules.
export const Route = createFileRoute("/equipe")({
  head: () => pageHead("Équipe & accès", "Invitez vos salariés et gérez leurs accès."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
