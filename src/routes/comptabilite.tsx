import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir AccountingWorkspace), comme les autres modules.
export const Route = createFileRoute("/comptabilite")({
  head: () => pageHead("Comptabilité (FEC)", "Écritures en partie double et export du fichier des écritures comptables pour les sociétés."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
