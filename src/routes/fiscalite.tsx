import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/app/ui";
import { PareFeuFiscal } from "@/components/app/PareFeuFiscal";

export const Route = createFileRoute("/fiscalite")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Fiscalité & charges URSSAF — LENK OS" },
      { name: "description", content: "Pare-feu fiscal : URSSAF ACRE, IR libératoire, TVA, CFE et reste à vivre réel." },
      { property: "og:title", content: "Fiscalité & URSSAF — LENK OS" },
      { property: "og:description", content: "Pare-feu fiscal : URSSAF ACRE, IR libératoire, TVA, CFE et reste à vivre réel." },
    ],
  }),
  component: () => (
    <>
      <PageHeader pole="Facturation & Trésorerie" title="Fiscalité & charges URSSAF" description="Ce qui doit rester sur le compte, et ce que vous pouvez vraiment vous verser." />
      <PareFeuFiscal />
    </>
  ),
});
