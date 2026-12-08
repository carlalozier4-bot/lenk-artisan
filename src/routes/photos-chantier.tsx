import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir SitePhotos), comme les autres modules.
export const Route = createFileRoute("/photos-chantier")({
  head: () => pageHead("Photos de chantier", "Photos prises en direct par vos salariés."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
