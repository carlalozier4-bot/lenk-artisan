import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module ImmoModule) dans l'espace connecté.
export const Route = createFileRoute("/bons-de-visite")({
  head: () => pageHead("Bons de visite signés", "Bons de visite signés par les visiteurs, avec comptes rendus."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
