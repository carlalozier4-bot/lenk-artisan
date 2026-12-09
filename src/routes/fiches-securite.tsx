import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module Artisans & Créateurs) dans l'espace connecté.
export const Route = createFileRoute("/fiches-securite")({
  head: () => pageHead("Fiches de sécurité des parfums", "Rubrique 2.2 des FDS, par parfum et par taux."),
  component: () => (
    <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace atelier connecté.</p>
  ),
});
