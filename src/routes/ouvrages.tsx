import { createFileRoute } from "@tanstack/react-router";
import { DemoWorks } from "@/components/app/DemoReferenceViews";

export const Route = createFileRoute("/ouvrages")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Ouvrages & Ratios — LENK OS" },
      { name: "description", content: "Catalogue d’ouvrages types avec temps unitaires et ratios matériaux, main-d’œuvre et marge." },
      { property: "og:title", content: "Ouvrages & Ratios — LENK OS" },
      { property: "og:description", content: "Catalogue d’ouvrages types avec temps unitaires et ratios matériaux, main-d’œuvre et marge." },
    ],
  }),
  component: DemoWorks,
});
