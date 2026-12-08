import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (voir PayrollWorkspace), comme les autres modules.
export const Route = createFileRoute("/paie")({
  head: () => pageHead("Paie", "Bulletins de paie calculés depuis le pointage, les congés et les arrêts."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace entreprise connecté.</p>,
});
