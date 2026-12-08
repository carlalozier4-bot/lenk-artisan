import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module ImmoModule) dans l'espace connecté.
export const Route = createFileRoute("/bareme")({
  head: () => pageHead("Barème d'honoraires", "Barème TTC affiché en vitrine, appliqué automatiquement aux mandats."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
