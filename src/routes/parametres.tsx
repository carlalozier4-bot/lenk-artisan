import { createFileRoute } from "@tanstack/react-router";
import { DemoSettings } from "@/components/app/DemoReferenceViews";

export const Route = createFileRoute("/parametres")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Paramètres entreprise — LENK OS" },
      { name: "description", content: "Identité, assurances, taux et préférences de facturation." },
      { property: "og:title", content: "Paramètres entreprise — LENK OS" },
      { property: "og:description", content: "Identité, assurances, taux et préférences de facturation." },
    ],
  }),
  component: DemoSettings,
});
