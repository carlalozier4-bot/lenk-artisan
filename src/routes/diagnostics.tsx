import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";

// Le contenu est rendu par RealWorkspace (module ImmoModule) dans l'espace connecté.
export const Route = createFileRoute("/diagnostics")({
  head: () => pageHead("Diagnostics & conformité (DDT)", "DPE, audit énergétique, amiante, plomb, électricité, gaz, termites, ERP."),
  component: () => <p className="text-sm text-muted-foreground">Ce module est disponible dans votre espace agence connecté.</p>,
});
