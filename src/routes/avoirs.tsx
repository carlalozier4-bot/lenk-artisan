import { createFileRoute } from "@tanstack/react-router";
import { DemoCredits } from "@/components/app/DemoReferenceViews";

export const Route = createFileRoute("/avoirs")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Impayés & relances — LENK OS" },
      { name: "description", content: "Suivi des factures impayées et procédure de relance jusqu’au commissaire de justice." },
      { property: "og:title", content: "Impayés & relances — LENK OS" },
      { property: "og:description", content: "Suivi des factures impayées et procédure de relance jusqu’au commissaire de justice." },
    ],
  }),
  component: DemoCredits,
});
