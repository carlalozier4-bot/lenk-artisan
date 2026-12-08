import { createFileRoute } from "@tanstack/react-router";
import { DemoProfit } from "@/components/app/DemoReferenceViews";

export const Route = createFileRoute("/rentabilite")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Rentabilité par corps d'état — LENK OS" },
      { name: "description", content: "Marge et déboursé sec ventilés par lot technique." },
      { property: "og:title", content: "Rentabilité par corps d'état — LENK OS" },
      { property: "og:description", content: "Marge et déboursé sec ventilés par lot technique." },
    ],
  }),
  component: DemoProfit,
});
