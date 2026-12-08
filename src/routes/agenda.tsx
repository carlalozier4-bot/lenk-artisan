import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module ImmoModule) dans l'espace connecté.
export const Route = createFileRoute("/agenda")({
  head: () => pageHead("Agenda des visites & clôtures", "Visites, offres, compromis, actes et remises de clés."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
