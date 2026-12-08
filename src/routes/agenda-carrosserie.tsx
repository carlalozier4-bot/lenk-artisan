import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (volet Garage) dans l'espace connecté.
export const Route = createFileRoute("/agenda-carrosserie")({
  head: () =>
    pageHead(
      "Agenda carrosserie",
      "Rendez-vous de l'atelier carrosserie, liés à l'agenda mécanique.",
    ),
  component: () => (
    <p className="text-sm text-muted-foreground">
      Ce module est disponible dans votre espace connecté.
    </p>
  ),
});
