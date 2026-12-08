import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/ui";
import { QrBorne } from "@/components/app/QrBorne";
import { SepaVirements } from "@/components/app/SepaVirements";
import { Pointage } from "@/routes/pointage";

export const Route = createFileRoute("/hub-extras")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Hub Extras & Pointage QR Code — LENK OS" },
      { name: "description", content: "Borne mobile QR code pour pointer extras et sous-traitants sur chantier." },
      { property: "og:title", content: "Hub Extras & QR Code — LENK OS" },
      { property: "og:description", content: "Borne mobile QR code pour pointer extras et sous-traitants sur chantier." },
    ],
  }),
  component: Pointage,
});
